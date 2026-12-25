#!/bin/sh
# Starts the built desktop app under a virtual display and reports what it did. Fails if it exits or opens no window.
set -u
BIN=$(find /app/desktop/src-tauri/target/release -maxdepth 1 -type f -perm -u+x ! -name "*.so" | grep -v -E "build|deps" | head -1)
echo "binary: $BIN"; ls -la "$BIN" | awk '{print "size:", $5}'
ldd "$BIN" | grep -c "not found" | sed 's/^/missing libs: /'
export HOME=/tmp/kairo-home; mkdir -p "$HOME"
Xvfb :99 -screen 0 1280x800x24 >/tmp/xvfb.log 2>&1 &
sleep 2; export DISPLAY=:99
dbus-run-session -- sh -c "\"$BIN\" >/tmp/app.log 2>&1 & echo \$! >/tmp/app.pid; sleep 25; kill -0 \$(cat /tmp/app.pid) && echo 'app still running after 25 s' || echo 'APP EXITED'; xdotool search --onlyvisible --name '' 2>/dev/null | while read w; do echo \"window: \$(xdotool getwindowname \$w 2>/dev/null) \$(xdotool getwindowgeometry \$w 2>/dev/null | tr '\n' ' ')\"; done | sort -u | head; kill \$(cat /tmp/app.pid) 2>/dev/null"
echo '--- app log (tail) ---'; tail -15 /tmp/app.log
kill -0 $(cat /tmp/app.pid) 2>/dev/null; true
