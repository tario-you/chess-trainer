#!/bin/bash
# Open Chess on the phone: bash ios/build.sh [sim]. Builds the web app, signs it and installs it on the paired iPhone;
# `sim` only builds it for the simulator, with the way to a Mac in the file $LINK, if any.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:/opt/homebrew/bin:$PATH"
[ "${PREBUILT:-}" = 1 ] || npm run build > /dev/null
b=ios/build; mkdir -p "$b/Assets.xcassets/AppIcon.appiconset" "$b/Assets.xcassets/Ground.colorset"
rm -rf ios/build/web; cp -Rc dist "$b/web"; rm -f "$b/web/sw.js" "$b/web/sw-warm.js" "$b"/web/workbox-*.js
sips -z 1024 1024 public/icon-maskable-512.png --out "$b/Assets.xcassets/AppIcon.appiconset/icon.png" > /dev/null
echo '{"images":[{"filename":"icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}' > "$b/Assets.xcassets/AppIcon.appiconset/Contents.json"
echo '{"colors":[{"idiom":"universal","color":{"color-space":"srgb","components":{"red":"0.188","green":"0.180","blue":"0.169","alpha":"1"}}}],"info":{"author":"xcode","version":1}}' > "$b/Assets.xcassets/Ground.colorset/Contents.json"
echo '{"info":{"author":"xcode","version":1}}' > "$b/Assets.xcassets/Contents.json"
# how the phone finds this Mac, and the key only the two of them hold (mac/link.swift): made here once, never in git
if [ "${1:-}" = sim ]; then
  if [ -n "${LINK:-}" ]; then cp "$LINK" "$b/link.json"; else echo '{}' > "$b/link.json"; fi
else
  (umask 077; python3 -I ios/link.py "$HOME/Library/Application Support/Open Chess/link.json" "$(scutil --get LocalHostName).local" 47822 "$b/link.json")
fi
(cd ios && xcodegen generate --quiet)
n="$(git rev-list --count HEAD)"
if [ "${1:-}" = sim ]; then
  xcodebuild -project ios/OpenChess.xcodeproj -scheme OpenChess -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath "$b/dd-sim" ARCHS=arm64 CURRENT_PROJECT_VERSION="$n" build -quiet
  echo "$PWD/$b/dd-sim/Build/Products/Debug-iphonesimulator/OpenChess.app"; exit
fi
xcodebuild -project ios/OpenChess.xcodeproj -scheme OpenChess -configuration Release -destination 'generic/platform=iOS' -derivedDataPath "$b/dd" -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$n" build -quiet
id="$(xcrun devicectl list devices --json-output - 2>/dev/null | python3 -I -c 'import json,sys
s=sys.stdin.read(); d=json.loads(s[s.index("{"):])["result"]["devices"]
print(next((x["identifier"] for x in d if x["hardwareProperties"].get("deviceType")=="iPhone" and x["hardwareProperties"].get("reality")=="physical" and x["connectionProperties"].get("pairingState")=="paired" and x["connectionProperties"].get("tunnelState")!="unavailable"),""))')"
[ -n "$id" ] || { echo "built; no phone in reach"; exit 3; }
xcrun devicectl device install app --device "$id" "$b/dd/Build/Products/Release-iphoneos/OpenChess.app" 2>&1 | tail -2
