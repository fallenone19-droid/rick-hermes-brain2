#!/bin/bash
# Stop the Command Center node on 127.0.0.1:8788 so the keepalive starts the code now on disk.
# Refuses any other process. Does not print secrets.
set -u
port=8788
pid=""
if command -v ss >/dev/null 2>&1; then
  pid=$(ss -ltnp "sport = :${port}" 2>/dev/null | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | head -1)
fi
if [ -z "${pid}" ]; then
  echo "CC_RESTART=NOT_LISTENING"
  exit 0
fi
cmd=$(tr '\0' ' ' < "/proc/${pid}/cmdline" 2>/dev/null || true)
case "${cmd}" in
  *node*server.js*) ;;
  *)
    echo "CC_RESTART=REFUSED"
    exit 0
    ;;
esac
kill -TERM "${pid}" 2>/dev/null || true
still=1
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if ! kill -0 "${pid}" 2>/dev/null; then
    still=0
    break
  fi
  sleep 0.25
done
if [ "${still}" -ne 0 ]; then
  echo "CC_RESTART=STILL_RUNNING"
  exit 1
fi
echo "CC_RESTART=STOPPED"
keepalive="/mnt/c/Users/falle/AppData/Local/hermes/scripts/rick-control-center-keepalive.ps1"
if [ -f "${keepalive}" ] && command -v powershell.exe >/dev/null 2>&1; then
  # -Once starts the backend and can hold the console open. Do not block the land.
  timeout 20 powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\\Users\\falle\\AppData\\Local\\hermes\\scripts\\rick-control-center-keepalive.ps1" -Once </dev/null >/tmp/cc-restart-keepalive.log 2>&1 || true
  echo "CC_RESTART_KEEPALIVE=LAUNCHED"
fi
exit 0
