#!/bin/bash
# Plays the installed web files in the real web view, unseen and silent: bash mac/check.sh [pictures folder]
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-mac/build/shots}"; mkdir -p "$out"
app="mac/build/Check.app"
rm -rf "$app"; mkdir -p "$app/Contents/MacOS"
cp -R "mac/build/Open Chess.app/Contents/Resources" "$app/Contents/Resources"
sed 's/com.tarioyou.openchess/com.tarioyou.openchess.check/; s/>OpenChess</>Check</' "mac/build/Open Chess.app/Contents/Info.plist" > "$app/Contents/Info.plist"
swiftc -O -swift-version 5 -D CHECK mac/main.swift mac/check.swift -o "$app/Contents/MacOS/Check"
codesign --force --sign - "$app" 2>/dev/null
out="$(cd "$out" && pwd)"
# its own storage, on disk as the app's is: a first launch with nothing saved, then a second one
rm -rf ~/Library/WebKit/com.tarioyou.openchess.check ~/Library/Caches/com.tarioyou.openchess.check
"$app/Contents/MacOS/Check" mac/check.js "$out"
"$app/Contents/MacOS/Check" mac/check-restart.js "$out"
