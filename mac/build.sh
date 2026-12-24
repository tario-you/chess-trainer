#!/bin/bash
# Builds "Open Chess.app" from this folder and puts it in /Applications. Progress is kept outside the app.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"
[ "${1:-}" = "--prebuilt" ] || npm run build
app="mac/build/Open Chess.app"
rm -rf mac/build && mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" mac/build/icon.iconset
cp -R dist "$app/Contents/Resources/web"
rm -f "$app/Contents/Resources/web/sw.js" "$app/Contents/Resources/web/sw-warm.js"
for s in 16 32 128 256 512; do
  sips -z $s $s mac/icon.png --out "mac/build/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) mac/icon.png --out "mac/build/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns mac/build/icon.iconset -o "$app/Contents/Resources/icon.icns"
# the layered icon, with its own look on a Mac with dark icons; it takes Xcode, and without it the plain one stands
if xcrun --find actool >/dev/null 2>&1; then
  xcrun actool mac/AppIcon.icon --compile "$app/Contents/Resources" --app-icon AppIcon --output-partial-info-plist mac/build/icon.plist \
    --platform macosx --minimum-deployment-target 14.0 --target-device mac >/dev/null
fi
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
swiftc -O -swift-version 5 mac/main.swift mac/progress.swift mac/explain.swift -o "$app/Contents/MacOS/OpenChess"
codesign --force --sign - "$app"
[ "${INSTALL:-1}" = 0 ] || { rm -rf "/Applications/Open Chess.app"; cp -R "$app" /Applications/; echo "installed /Applications/Open Chess.app"; }
