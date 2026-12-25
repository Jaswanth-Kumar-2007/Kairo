//! What Kai can notice about your desktop, and the optional app-time log.
//!
//! Privacy rules, enforced here:
//!  * Window titles, page contents, keystrokes and screenshots are never read.
//!  * "Reactions" use two yes/no facts that are never stored or logged: "did the foreground window change?" and
//!    "is the focused control a password box?" (Windows UI Automation `IsPassword`, a flag, not the text).
//!  * The app-time log (off by default) stores only the program name (e.g. `chrome`) and whole seconds per day, in a file on this
//!    computer. It is never uploaded. Time while you are idle (no input for 2 minutes) is not counted.
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
#[cfg(windows)]
use std::time::Duration;
#[cfg(windows)]
use tauri::Emitter;
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct Watch { pub reactions: bool, pub track: bool }
pub type WatchState = Arc<Mutex<Watch>>;

#[tauri::command]
pub fn set_watch(state: State<WatchState>, reactions: bool, track: bool) {
  if let Ok(mut w) = state.lock() { w.reactions = reactions; w.track = track; }
}

fn dir(app: &AppHandle) -> Option<std::path::PathBuf> {
  let d = app.path().app_data_dir().ok()?.join("activity");
  std::fs::create_dir_all(&d).ok()?;
  Some(d)
}

type Day = BTreeMap<String, u64>;

fn load(path: &std::path::Path) -> Day {
  std::fs::read_to_string(path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Last `days` days, newest last: [(YYYY-MM-DD, [(program, seconds)])], each day sorted by time spent.
#[tauri::command]
pub fn activity_recent(app: AppHandle, days: usize) -> Vec<(String, Vec<(String, u64)>)> {
  let Some(d) = dir(&app) else { return vec![] };
  let mut names: Vec<String> = std::fs::read_dir(&d).into_iter().flatten().flatten()
    .filter_map(|e| e.file_name().to_str().map(|s| s.trim_end_matches(".json").to_string())).collect();
  names.sort();
  let keep = names.len().saturating_sub(days);
  names[keep..].iter().map(|n| {
    let mut v: Vec<(String, u64)> = load(&d.join(format!("{n}.json"))).into_iter().collect();
    v.sort_by(|a, b| b.1.cmp(&a.1));
    (n.clone(), v)
  }).collect()
}

#[tauri::command]
pub fn activity_clear(app: AppHandle) {
  if let Some(d) = dir(&app) { let _ = std::fs::remove_dir_all(&d); }
}


/// What a program is usually used for, from its executable name only. Browsers are deliberately not classified: telling
/// YouTube from a spreadsheet would need the window title or the page, which Kairo never reads.
pub fn classify(stem: &str) -> &'static str {
  match stem {
    "spotify" | "itunes" | "applemusic" | "music.ui" | "tidal" | "deezer" | "musicbee" | "foobar2000" | "winamp" | "aimp" | "zunemusic" | "amazon music" | "youtube music" | "soundcloud" => "music",
    "vlc" | "mpc-hc" | "mpc-hc64" | "mpc-be" | "mpc-be64" | "potplayer" | "potplayermini" | "potplayermini64" | "video.ui" | "netflix" | "primevideo" | "disneyplus" | "plex" | "kodi" | "stremio" | "wmplayer" | "mpv" => "video",
    "acrord32" | "acrord64" | "acrobat" | "sumatrapdf" | "foxitreader" | "foxitpdfreader" | "kindle" | "calibre" | "ebook-viewer" | "zotero" | "okular" | "evince" => "reading",
    "code" | "cursor" | "devenv" | "idea64" | "pycharm64" | "webstorm64" | "rider64" | "clion64" | "studio64" | "windowsterminal" | "wt" | "cmd" | "powershell" | "pwsh" | "notepad++" | "sublime_text" | "excel" | "winword" | "powerpnt" | "onenote" | "figma" | "postman" | "githubdesktop" => "working",
    "chrome" | "msedge" | "firefox" | "brave" | "opera" | "vivaldi" | "arc" | "zen" => "browser",   // kind of site comes from the extension
    _ => "",
  }
}

#[cfg(windows)]
fn program_stem(hwnd: windows::Win32::Foundation::HWND) -> Option<(u32, String)> {
  use windows::core::PWSTR;
  use windows::Win32::Foundation::CloseHandle;
  use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
  use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;
  unsafe {
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let mut buf = [0u16; 520]; let mut len = buf.len() as u32;
    let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
    let _ = CloseHandle(h);
    if !ok { return None; }
    let full = String::from_utf16_lossy(&buf[..len as usize]);
    Some((pid, std::path::Path::new(&full).file_stem()?.to_str()?.to_lowercase()))
  }
}

#[cfg(test)]
mod tests {
  use super::classify;
  #[test]
  fn programs_map_to_what_you_are_doing() {
    assert_eq!(classify("spotify"), "music");
    assert_eq!(classify("vlc"), "video");
    assert_eq!(classify("sumatrapdf"), "reading");
    assert_eq!(classify("code"), "working");
    assert_eq!(classify("chrome"), "browser");   // browsers are never guessed: the extension says what site is open
    assert_eq!(classify("notepad"), "");
  }
}

#[cfg(windows)]
pub fn start(app: AppHandle, state: WatchState) {
  use windows::core::PWSTR;
  use windows::Win32::Foundation::{CloseHandle, HWND};
  use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
  use windows::Win32::System::SystemInformation::{GetLocalTime, GetTickCount};
  use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
  use windows::Win32::UI::Accessibility::{CUIAutomation, IUIAutomation};
  use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
  use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

  std::thread::spawn(move || unsafe {
    let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    let uia: Option<IUIAutomation> = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok();
    let mut last_hwnd = HWND(std::ptr::null_mut());
    let mut was_password = false;
    let mut last_kind = "";
    let mut today = Day::new();
    let mut today_key = String::new();
    let mut since_save = 0u64;
    let mut tick_ms = 0u64;
    loop {
      std::thread::sleep(Duration::from_millis(250));
      tick_ms += 250;
      let (reactions, track) = state.lock().map(|w| (w.reactions, w.track)).unwrap_or((false, false));
      if !reactions && !last_kind.is_empty() { last_kind = ""; let _ = app.emit_to("companion", "kairo-activity", ""); }
      if !reactions && !track { was_password = false; continue; }

      let hwnd = GetForegroundWindow();
      if hwnd != last_hwnd {
        if reactions && !last_hwnd.0.is_null() { let _ = app.emit_to("companion", "kairo-appswitch", ()); }
        last_hwnd = hwnd;
        if reactions && !hwnd.0.is_null() {
          // Kai's own windows do not change the mood; any other program is only turned into one word.
          if let Some((pid, stem)) = program_stem(hwnd) {
            if pid != std::process::id() {
              let kind = classify(&stem);
              if kind != last_kind { last_kind = kind; let _ = app.emit_to("companion", "kairo-activity", kind); }
            }
          }
        }
      }
      if reactions {
        let pw = uia.as_ref().and_then(|u| u.GetFocusedElement().ok()).and_then(|e| e.CurrentIsPassword().ok()).map(|b| b.as_bool()).unwrap_or(false);
        if pw != was_password { was_password = pw; let _ = app.emit_to("companion", "kairo-password", pw); }
      }

      if track && tick_ms >= 1000 {
        tick_ms = 0;
        let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        let idle_ms = if GetLastInputInfo(&mut li).as_bool() { GetTickCount().wrapping_sub(li.dwTime) } else { 0 };
        if idle_ms < 120_000 && !hwnd.0.is_null() {
          let mut pid = 0u32;
          GetWindowThreadProcessId(hwnd, Some(&mut pid));
          if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut buf = [0u16; 520]; let mut len = buf.len() as u32;
            if QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok() {
              let full = String::from_utf16_lossy(&buf[..len as usize]);
              let name = std::path::Path::new(&full).file_stem().and_then(|s| s.to_str()).unwrap_or("unknown").to_lowercase();
              let t = GetLocalTime();
              let key = format!("{:04}-{:02}-{:02}", t.wYear, t.wMonth, t.wDay);
              if key != today_key {
                if let Some(d) = dir(&app) { if !today_key.is_empty() { let _ = std::fs::write(d.join(format!("{today_key}.json")), serde_json::to_string(&today).unwrap_or_default()); } today = load(&d.join(format!("{key}.json"))); }
                today_key = key;
              }
              *today.entry(name).or_insert(0) += 1;
              since_save += 1;
            }
            let _ = CloseHandle(h);
          }
        }
        if since_save >= 30 && !today_key.is_empty() {
          since_save = 0;
          if let Some(d) = dir(&app) { let _ = std::fs::write(d.join(format!("{today_key}.json")), serde_json::to_string(&today).unwrap_or_default()); }
        }
      }
    }
  });
}

#[cfg(not(windows))]
pub fn start(_app: AppHandle, _state: WatchState) {}
