use tauri::{
  menu::{MenuBuilder, MenuItemBuilder},
  tray::TrayIconBuilder,
  AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

/// Shows the main window and asks it to open `path` (a route such as "/tasks").
#[tauri::command]
fn open_main(app: AppHandle, path: Option<String>) {
  if let Some(w) = app.get_webview_window("main") {
    let _ = w.show();
    let _ = w.unminimize();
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // A second launch just brings the first one forward; never two mascots.
    .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| open_main(app.clone(), None)))
    // Remember window positions. Visibility is handled by the app itself.
    .plugin(
      tauri_plugin_window_state::Builder::default()
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
        .build(),
    )
    .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
    .invoke_handler(tauri::generate_handler![open_main, set_mascot_visible, fit_companion, place_companion_default, save_positions, set_autostart, get_autostart])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
      }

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
