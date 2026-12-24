#!/bin/bash
# Puts the build that was checked into Applications without taking the app from under its player: waits until
# another app is in front, then swaps it and opens it again behind that one. bash mac/install.sh
set -uo pipefail
cd "$(dirname "$0")/.."
new="mac/build/Open Chess.app"; old="/Applications/Open Chess.app"; id=com.tarioyou.openchess
[ -x "$new/Contents/MacOS/OpenChess" ] || { echo "no build"; exit 1; }
# the installed one, never a build another check has open
pid() { pgrep -f "^$old/Contents/MacOS/OpenChess" | head -1; }
front() { lsappinfo info -only bundleid "$(lsappinfo front)" | grep -q "\"$id\""; }
away=0
while [ -n "$(pid)" ] && [ $away -lt 3 ]; do front && away=0 || away=$((away + 1)); sleep 1; done
was="$(pid)"
if [ -n "$was" ]; then
  # asked to quit, not killed: it sends its last tries to GitHub first
  osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSRunningApplication.runningApplicationWithProcessIdentifier($was).terminate" >/dev/null
  for _ in $(seq 1 24); do kill -0 "$was" 2>/dev/null || break; sleep 0.5; done
  kill -0 "$was" 2>/dev/null && { echo "still open, nothing changed"; exit 1; }
fi
rm -rf "$old" && cp -R "$new" "$old" || exit 1
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$old"
[ -z "$was" ] || open -g "$old"
sleep 2; diff -rq "$new" "$old" && echo "installed $(date '+%-I:%M:%S %p'), $([ -n "$was" ] && echo "open again as $(pid)" || echo "was not open")"
