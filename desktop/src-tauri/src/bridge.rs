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
  use super::parse;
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
}
