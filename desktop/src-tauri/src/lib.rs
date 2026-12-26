mod bridge;
mod watch;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{State, 
  menu::{MenuBuilder, MenuItemBuilder},
  tray::TrayIconBuilder,
  AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

/// Wander mode. The page decides when Kai may move (nothing needs attention, not focusing, not dragged);
/// this side only does the walking so it is smooth and costs no page work.
#[derive(Default)]
struct Roam { enabled: bool, paused: bool }
type RoamState = Arc<Mutex<Roam>>;

#[tauri::command]
fn set_roam(state: State<RoamState>, enabled: bool, paused: bool) {
  if let Ok(mut r) = state.lock() { r.enabled = enabled; r.paused = paused; }
}

fn start_roaming(app: AppHandle, state: RoamState) {
  std::thread::spawn(move || {
    let mut seed: u64 = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(88172645463325252) | 1;
    let mut rnd = move || { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; seed };
    let mut target: Option<f64> = None;
    let mut wait_until = Instant::now() + Duration::from_secs(4);
    let mut moving = false;
    let mut dir: i32 = 1;
    let mut x_f: f64 = 0.0;
    let tick = Duration::from_millis(33);
    loop {
      std::thread::sleep(tick);
      let (enabled, paused) = state.lock().map(|r| (r.enabled, r.paused)).unwrap_or((false, true));
      let Some(w) = app.get_webview_window("companion") else { continue };
      let active = enabled && !paused && w.is_visible().unwrap_or(false);
      if !active {
        if moving { moving = false; target = None; let _ = app.emit_to("companion", "kairo-roam", serde_json::json!({ "moving": false, "dir": dir })); }
        wait_until = Instant::now() + Duration::from_secs(3);
        continue;
      }
      let (Ok(pos), Ok(size), Ok(Some(mon))) = (w.outer_position(), w.outer_size(), w.current_monitor()) else { continue };
      let wa = mon.work_area();
      let left = wa.position.x as f64 + 8.0;
      let right = (wa.position.x + wa.size.width as i32) as f64 - size.width as f64 - 8.0;
      if !moving {
        if Instant::now() < wait_until { continue; }
        // pick a new spot somewhere along the screen, at least 120 px away
        let span = (right - left).max(1.0);
        let mut t = left + (rnd() % 10_000) as f64 / 10_000.0 * span;
        if (t - pos.x as f64).abs() < 120.0 { t = if (pos.x as f64) > left + span / 2.0 { left } else { right }; }
        target = Some(t); x_f = pos.x as f64; dir = if t > x_f { 1 } else { -1 }; moving = true;
        let _ = app.emit_to("companion", "kairo-roam", serde_json::json!({ "moving": true, "dir": dir }));
      }
      if let Some(t) = target {
        // if the user dragged the window meanwhile, continue from where it is now
        if (x_f - pos.x as f64).abs() > 6.0 { x_f = pos.x as f64; }
        let step = 70.0 * mon.scale_factor() * 0.033;
        x_f += step * dir as f64;
        let done = (dir > 0 && x_f >= t) || (dir < 0 && x_f <= t);
        if done { x_f = t; }
        let _ = w.set_position(PhysicalPosition::new(x_f.round() as i32, pos.y));
        if done {
          moving = false; target = None;
          wait_until = Instant::now() + Duration::from_secs(5 + rnd() % 10);
          let _ = app.emit_to("companion", "kairo-roam", serde_json::json!({ "moving": false, "dir": dir }));
        }
      }
    }
  });
}

const MAIN_W: f64 = 1180.0;
const MAIN_H: f64 = 780.0;
const MAIN_MIN_W: f64 = 900.0;
const MAIN_MIN_H: f64 = 600.0;

/// Shows the main window and asks it to open `path` (a route such as "/tasks").
#[tauri::command]
fn open_main(app: AppHandle, path: Option<String>) {
  if let Some(w) = app.get_webview_window("main") {
    let _ = w.show();
    let _ = w.unminimize();
    // A hidden or minimized window can be remembered at a collapsed size (a small box showing only the menu). Never open smaller than the app is meant to be.
    let sf = w.scale_factor().unwrap_or(1.0);
    if let Ok(size) = w.inner_size() {
      if (size.width as f64) < MAIN_MIN_W * sf || (size.height as f64) < MAIN_MIN_H * sf {
        let _ = w.set_size(tauri::LogicalSize::new(MAIN_W, MAIN_H));
        let _ = w.center();
      }
    }
    let _ = w.set_focus();
    if let Some(p) = path {
      let _ = app.emit_to("main", "kairo-navigate", p);
    }
  }
}

/// Shows or hides the mascot window. The mascot page remembers the choice.
#[tauri::command]
fn set_mascot_visible(app: AppHandle, visible: bool) {
  if let Some(w) = app.get_webview_window("companion") {
    let _ = if visible { w.show() } else { w.hide() };
    if visible { let _ = w.set_always_on_top(true); let _ = w.set_visible_on_all_workspaces(true); }
  }
}

/// The mascot window is only as tall as its content (Kai plus any reminder bubbles), growing upward from its bottom edge,
/// so the transparent window never covers more of the screen than needed.
#[tauri::command]
fn fit_companion(app: AppHandle, height: f64) {
  if let Some(w) = app.get_webview_window("companion") {
    let sf = w.scale_factor().unwrap_or(1.0);
    if let (Ok(pos), Ok(size)) = (w.outer_position(), w.outer_size()) {
      let new_h = (height.clamp(120.0, 720.0) * sf).round() as u32;
      if new_h.abs_diff(size.height) < 2 {
        return;
      }
      let bottom = pos.y + size.height as i32;
      let _ = w.set_size(PhysicalSize::new(size.width, new_h));
      let _ = w.set_position(PhysicalPosition::new(pos.x, (bottom - new_h as i32).max(0)));
    }
  }
}

/// First run only: put the mascot at the bottom-right of the primary screen, above the taskbar.
#[tauri::command]
fn place_companion_default(app: AppHandle) {
  if let Some(w) = app.get_webview_window("companion") {
    if let (Ok(Some(m)), Ok(size)) = (w.primary_monitor(), w.outer_size()) {
      let sf = m.scale_factor();
      let x = m.position().x + m.size().width as i32 - size.width as i32 - (24.0 * sf) as i32;
      let y = m.position().y + m.size().height as i32 - size.height as i32 - (72.0 * sf) as i32;
      let _ = w.set_position(PhysicalPosition::new(x, y.max(0)));
    }
  }
}

/// Writes window positions to disk now. Called after the mascot has been dragged, so the spot survives even if the
/// app is killed or the computer loses power (the plugin otherwise saves only on a clean exit).
#[tauri::command]
fn save_positions(app: AppHandle) -> Result<(), String> {
  app.save_window_state(StateFlags::all() - StateFlags::VISIBLE).map_err(|e| e.to_string())
}

/// Start with the computer. Only ever called from an explicit switch in Settings.
#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
  let m = app.autolaunch();
  if enabled { m.enable() } else { m.disable() }.map_err(|e| e.to_string())?;
  m.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
  app.autolaunch().is_enabled().unwrap_or(false)
}

/// A system notification (Windows toast, Linux desktop notification). Used when the mascot is switched off and for the "test notification" button.
#[tauri::command]
fn notify_desktop(app: AppHandle, title: String, body: String) -> Result<(), String> {
  use tauri_plugin_notification::NotificationExt;
  let t: String = title.chars().take(80).collect();
  let b: String = body.chars().take(240).collect();
  app.notification().builder().title(t).body(b).show().map_err(|e| e.to_string())
}

/// Linux only. Two things make the mascot unreliable there, so they are handled before the window toolkit starts:
///  * On Wayland an application may not place a window or keep it on top, so the mascot would sit in a random spot and sink behind other windows.
///    Running through XWayland (when it is available) gives a normal window that can be placed and kept on top.
///  * The WebKitGTK renderer path used by default on some graphics drivers (notably NVIDIA on Ubuntu 24.04) shows a blank white window.
///    The software-compositing-safe path is used unless the user already chose one.
#[cfg(target_os = "linux")]
fn linux_display_setup() {
  let has = |k: &str| std::env::var_os(k).map(|v| !v.is_empty()).unwrap_or(false);
  // SAFETY: called first thing in run(), before any other thread exists.
  unsafe {
    if has("WAYLAND_DISPLAY") && has("DISPLAY") && !has("GDK_BACKEND") { std::env::set_var("GDK_BACKEND", "x11"); }
    if !has("WEBKIT_DISABLE_DMABUF_RENDERER") { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1"); }
  }
}

/// Linux only: keep the mascot on every desktop/workspace and on top. Some window managers forget "on top" when a window is shown again.
#[cfg(target_os = "linux")]
fn keep_mascot_on_display(app: AppHandle) {
  std::thread::spawn(move || loop {
    std::thread::sleep(Duration::from_secs(5));
    if let Some(w) = app.get_webview_window("companion") {
      if w.is_visible().unwrap_or(false) {
        let _ = w.set_visible_on_all_workspaces(true);
        let _ = w.set_always_on_top(true);
        let _ = w.set_skip_taskbar(true);
      }
    }
  });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  #[cfg(target_os = "linux")]
  linux_display_setup();
  tauri::Builder::default()
    .plugin(tauri_plugin_notification::init())
    // A second launch just brings the first one forward; never two mascots.
    .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| open_main(app.clone(), None)))
    // Remember window positions. Visibility is handled by the app itself.
    .plugin(
      tauri_plugin_window_state::Builder::default()
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
        // Only the mascot's position is remembered. The main window always opens at its normal size: remembering it while hidden or minimized is what produced the tiny window.
        .with_denylist(&["main"])
        .build(),
    )
    .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
    .manage(RoamState::default())
    .manage(watch::WatchState::default())
    .invoke_handler(tauri::generate_handler![watch::set_watch, watch::activity_recent, watch::activity_clear, set_roam, open_main, set_mascot_visible, fit_companion, place_companion_default, save_positions, set_autostart, get_autostart, bridge::set_focus_state, notify_desktop])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
      }

      watch::start(app.handle().clone(), app.state::<watch::WatchState>().inner().clone());
      {
        // The extension's site hints are only passed on while "reactions" (Settings → Mascot) is on.
        let st = app.state::<watch::WatchState>().inner().clone();
        bridge::start(app.handle().clone(), move || st.lock().map(|w| w.reactions).unwrap_or(false));
      }
      #[cfg(target_os = "linux")]
      keep_mascot_on_display(app.handle().clone());
      start_roaming(app.handle().clone(), app.state::<RoamState>().inner().clone());

      // Started by "start with the computer": go straight to the tray and the mascot.
      let minimized = std::env::args().any(|a| a == "--minimized");
      if !minimized {
        if let Some(w) = app.get_webview_window("main") {
          let _ = w.show();
        }
      }

      let open = MenuItemBuilder::with_id("open", "Open Kairo").build(app)?;
      let mascot = MenuItemBuilder::with_id("mascot", "Show or hide the mascot").build(app)?;
      let quit = MenuItemBuilder::with_id("quit", "Quit Kairo").build(app)?;
      let menu = MenuBuilder::new(app).items(&[&open, &mascot, &quit]).build()?;
      let mut tray = TrayIconBuilder::new()
        .tooltip("Kairo")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
          "open" => open_main(app.clone(), None),
          "mascot" => {
            if let Some(w) = app.get_webview_window("companion") {
              let show = !w.is_visible().unwrap_or(false);
              let _ = if show { w.show() } else { w.hide() };
              let _ = app.emit_to("companion", "kairo-mascot-visible", show);
            }
          }
          "quit" => app.exit(0),
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let tauri::tray::TrayIconEvent::Click { button: tauri::tray::MouseButton::Left, button_state: tauri::tray::MouseButtonState::Up, .. } = event {
            open_main(tray.app_handle().clone(), None);
          }
        });
      if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
      }
      tray.build(app)?;
      Ok(())
    })
    // Closing a window only hides it: the main window leaves Kairo (and the mascot) running in the tray, and an
    // accidental Alt+F4 on the mascot hides it instead of destroying it. "Quit Kairo" in the tray menu exits.
    .on_window_event(|window, event| {
      // The mascot page shows a "being carried" face while the window is moved by hand.
      if let WindowEvent::Moved(_) = event {
        if window.label() == "companion" { let _ = window.app_handle().emit_to("companion", "kairo-moved", ()); }
      }
      if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.hide();
        if window.label() == "companion" {
          let _ = window.app_handle().emit_to("companion", "kairo-mascot-visible", false);
        }
      }
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
