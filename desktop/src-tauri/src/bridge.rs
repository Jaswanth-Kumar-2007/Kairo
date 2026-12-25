//! A tiny local-only listener so the Kairo browser extension can tell the mascot what kind of site is open.
//!
//! What it accepts: one short word per request (`social|1`, `video|0`, `clear` ...): a site *kind* and whether a focus session is
//! running. Never an address, title or page content. It listens on 127.0.0.1 only, refuses requests that come from a web page
//! (only browser-extension origins or no origin), refuses unexpected Host headers (DNS rebinding) and ignores everything else.
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub const PORT: u16 = 47213;

/// The focus session the desktop app is running, as one short line the browser extension may read: `focus|<end ms>|<goal>` or `none`.
/// The app's window sets it; the extension asks for it so a distracting site opened during a desktop focus session is noticed too.
static FOCUS: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());

#[tauri::command]
pub fn set_focus_state(line: String) {
  let clean: String = line.chars().filter(|c| !c.is_control()).take(160).collect();
  let ok = clean == "none" || clean.starts_with("focus|");
  if let Ok(mut f) = FOCUS.lock() { *f = if ok { clean } else { "none".into() }; }
}
fn focus_line() -> String { FOCUS.lock().map(|f| if f.is_empty() { "none".to_string() } else { f.clone() }).unwrap_or_else(|_| "none".into()) }

/// Same safety checks as `parse`, for `GET /focus`.
pub fn is_focus_request(raw: &str) -> bool {
  let Some((head, _)) = raw.split_once("\r\n\r\n") else { return false };
  let mut lines = head.split("\r\n");
  if lines.next().map(str::trim) != Some("GET /focus HTTP/1.1") { return false; }
  let mut host_ok = false;
  for l in lines {
    let Some((k, v)) = l.split_once(':') else { return false };
    let (k, v) = (k.trim().to_ascii_lowercase(), v.trim());
    if k == "host" { host_ok = v == format!("127.0.0.1:{PORT}") || v == format!("localhost:{PORT}"); }
    if k == "origin" && !(v.starts_with("chrome-extension://") || v.starts_with("moz-extension://")) { return false; }
  }
  host_ok
}

/// Returns the message to pass on, or None if the request must be ignored.
pub fn parse(raw: &str) -> Option<String> {
  let (head, body) = raw.split_once("\r\n\r\n")?;
  let mut lines = head.split("\r\n");
  if lines.next()?.trim() != "POST /site HTTP/1.1" { return None; }
  let mut host_ok = false;
  for l in lines {
    let (k, v) = l.split_once(':')?;
    let (k, v) = (k.trim().to_ascii_lowercase(), v.trim());
    if k == "host" { host_ok = v == format!("127.0.0.1:{PORT}") || v == format!("localhost:{PORT}"); }
    if k == "origin" && !(v.starts_with("chrome-extension://") || v.starts_with("moz-extension://")) { return None; }   // a web page, not our extension
  }
  if !host_ok { return None; }
  let b = body.trim();
  let ok = b == "clear" || matches!(b.split_once('|'), Some((k, f)) if ["social", "video", "music", "reading", "work"].contains(&k) && (f == "0" || f == "1"));
  ok.then(|| b.to_string())
}

fn handle(mut s: TcpStream, app: &AppHandle, enabled: &dyn Fn() -> bool) {
  let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
  let mut buf = [0u8; 1024]; let mut n = 0;
  while n < buf.len() {
    match s.read(&mut buf[n..]) { Ok(0) | Err(_) => break, Ok(k) => { n += k; if buf[..n].windows(4).any(|w| w == b"\r\n\r\n") && n > 40 { break; } } }
  }
  // the body may arrive in a second packet
  if let Ok(t) = std::str::from_utf8(&buf[..n]) {
    let mut text = t.to_string();
    if let Some((_, body)) = text.split_once("\r\n\r\n") { if body.is_empty() { let mut more = [0u8; 64]; if let Ok(k) = s.read(&mut more) { text.push_str(&String::from_utf8_lossy(&more[..k])); } } }
    if is_focus_request(&text) {
      let body = focus_line();
      let _ = s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body).as_bytes());
      return;
    }
    if let Some(msg) = parse(&text) { if enabled() { let _ = app.emit_to("companion", "kairo-site", msg); } }
  }
  let _ = s.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
}

pub fn start(app: AppHandle, enabled: impl Fn() -> bool + Send + 'static) {
  std::thread::spawn(move || {
    let Ok(l) = TcpListener::bind(("127.0.0.1", PORT)) else { return };   // another copy of the app already owns it
    for s in l.incoming().flatten() { handle(s, &app, &enabled); }
  });
}

#[cfg(test)]
mod tests {
  use super::{is_focus_request, parse};
  fn req(origin: &str, host: &str, body: &str) -> String {
    format!("POST /site HTTP/1.1\r\nHost: {host}\r\n{origin}Content-Type: text/plain\r\nContent-Length: {}\r\n\r\n{body}", body.len())
  }
  #[test]
  fn accepts_only_short_kind_messages_from_the_extension() {
    assert_eq!(parse(&req("Origin: chrome-extension://abc\r\n", "127.0.0.1:47213", "social|1")).as_deref(), Some("social|1"));
    assert_eq!(parse(&req("", "localhost:47213", "clear")).as_deref(), Some("clear"));
    assert_eq!(parse(&req("Origin: https://evil.example\r\n", "127.0.0.1:47213", "social|1")), None);   // a web page
    assert_eq!(parse(&req("", "evil.example:47213", "social|1")), None);                                   // DNS rebinding
    assert_eq!(parse(&req("", "127.0.0.1:47213", "https://instagram.com/x")), None);                       // never addresses
    assert_eq!(parse(&req("", "127.0.0.1:47213", "social|2")), None);
    assert_eq!(parse("GET /site HTTP/1.1\r\nHost: 127.0.0.1:47213\r\n\r\n"), None);
  }
  #[test]
  fn focus_state_is_only_served_to_the_extension() {
    assert!(is_focus_request("GET /focus HTTP/1.1\r\nHost: 127.0.0.1:47213\r\nOrigin: chrome-extension://abc\r\n\r\n"));
    assert!(is_focus_request("GET /focus HTTP/1.1\r\nHost: 127.0.0.1:47213\r\n\r\n"));
    assert!(!is_focus_request("GET /focus HTTP/1.1\r\nHost: 127.0.0.1:47213\r\nOrigin: https://evil.example\r\n\r\n"));
    assert!(!is_focus_request("GET /focus HTTP/1.1\r\nHost: evil.example:47213\r\n\r\n"));
    assert!(!is_focus_request("GET /other HTTP/1.1\r\nHost: 127.0.0.1:47213\r\n\r\n"));
  }
}
