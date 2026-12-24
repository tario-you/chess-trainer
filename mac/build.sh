#!/bin/bash
# Builds "Open Chess.app" from this folder and puts it in /Applications. Progress is kept outside the app.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"
[ "${1:-}" = "--prebuilt" ] || npm run build
app="mac/build/Open Chess.app"
rm -rf mac/build && mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp -R dist "$app/Contents/Resources/web"
rm -f "$app/Contents/Resources/web/sw.js" "$app/Contents/Resources/web/sw-warm.js"
# the icons and the two Swift programs are made again only when what goes into them changed
kept() { # name, the files it is made from: its folder in mac/kept, emptied when they changed
  local n="$1" h; shift
  h="$(cat "$@" | shasum | cut -c1-12)"; at="mac/kept/$n-$h"
  [ -e "$at/done" ] && return 1
  rm -rf mac/kept/"$n"-*; mkdir -p "$at"
}
if kept icon mac/icon.png mac/AppIcon.icon/icon.json mac/AppIcon.icon/Assets/*; then
mkdir "$at/icon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s mac/icon.png --out "$at/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) mac/icon.png --out "$at/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
mkdir "$at/out"; iconutil -c icns "$at/icon.iconset" -o "$at/out/icon.icns"
# the layered icon, with its own look on a Mac with dark icons; it takes Xcode, and without it the plain one stands
if xcrun --find actool >/dev/null 2>&1; then
  xcrun actool mac/AppIcon.icon --compile "$at/out" --app-icon AppIcon --output-partial-info-plist "$at/icon.plist" \
    --platform macosx --minimum-deployment-target 14.0 --target-device mac >/dev/null
fi
touch "$at/done"
fi
cp -R "$at/out/" "$app/Contents/Resources/"
cat > "$app/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.tarioyou.openchess</string>
<key>CFBundleName</key><string>Open Chess</string>
<key>CFBundleExecutable</key><string>OpenChess</string>
<key>CFBundleIconFile</key><string>icon</string>
$([ -f "$app/Contents/Resources/Assets.car" ] && echo "<key>CFBundleIconName</key><string>AppIcon</string>")
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$(node -p "require('./package.json').version")</string>
<key>CFBundleVersion</key><string>$(git rev-list --count HEAD)</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
P
src=(mac/main.swift mac/files.swift mac/progress.swift mac/explain.swift mac/link.swift mac/phone.swift)
if kept app "${src[@]}" mac/check.swift; then
  swiftc -O -swift-version 5 "${src[@]}" -o "$at/OpenChess" & one=$!
  swiftc -O -swift-version 5 -D CHECK "${src[@]}" mac/check.swift -o "$at/Check"
  wait $one; touch "$at/done"
fi
cp "$at/OpenChess" "$app/Contents/MacOS/OpenChess"; cp "$at/Check" mac/build/check-bin
# the firewall lets a Developer ID in without asking, and no other certificate of one's own (the phone calls: mac/phone.swift);
# signed by nobody the app is the same, and the first call from the phone asks
ids="$(security find-identity -v -p codesigning | grep "Developer ID Application" || true)"
id="$( (grep BF9Z3WACSH <<< "$ids" || cat <<< "$ids") | awk 'NR == 1 {print $2}')"
codesign --force --timestamp=none --sign "${id:--}" "$app"
[ "${INSTALL:-1}" = 0 ] || { rm -rf "/Applications/Open Chess.app"; cp -R "$app" /Applications/; echo "installed /Applications/Open Chess.app"; }
