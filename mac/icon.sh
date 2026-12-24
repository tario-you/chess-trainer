#!/bin/bash
# The app's icon in every size, from the Chessnut knight (Alexis Luengas, Apache-2.0) the board already uses: bash mac/icon.sh
# Bone on red, its straight edges running off the tile. Needs rsvg-convert and ImageMagick.
set -euo pipefail
cd "$(dirname "$0")/.."
red='#E8432A' bone='#F7F1E3' ink='#141416'
t="$(mktemp -d /private/tmp/open-chess-icon.XXXXXX)"; trap 'rm -rf "$t"' EXIT
sed "s/<path d=/<path fill=\"$bone\" d=/; s/#f2f2f2/$ink/" src/assets/pieces/chessnut/bN.svg > "$t/knight.svg"
grep -q "$bone" "$t/knight.svg" && grep -q "$ink" "$t/knight.svg" # the drawing changed: colours would be lost
rsvg-convert -w 2800 -h 2800 "$t/knight.svg" -o "$t/k.png"; magick "$t/k.png" -trim +repage "$t/k.png"
tile() { # size knight-height out: a square tile, the knight past its right edge and its bottom
  local h=$2 w; magick "$t/k.png" -resize "x$h" "$t/s.png"; w=$(magick identify -format %w "$t/s.png")
  magick -size "$1x$1" "xc:$red" "$t/s.png" -gravity northwest -geometry "+$(($1 - w + $1 * 5 / 100))+$(($1 * 12 / 100))" -compose over -composite "PNG24:$3"
}
round() { # in size out: macOS's rounded square
  magick -size "$2x$2" xc:black -fill white -draw "roundrectangle 0,0 $(($2 - 1)),$(($2 - 1)) $(($2 * 225 / 1000)),$(($2 * 225 / 1000))" "$t/r.png"
  magick "$1" "$t/r.png" -alpha off -compose CopyOpacity -composite "PNG32:$3"
}
tile 1648 1600 "$t/tile.png"; round "$t/tile.png" 1648 "$t/round.png"
# macOS 26 draws the tile itself from a colour and a layer. Without this it repaints a flat icon black on a Mac with
# dark icons, and puts a glass rim round the drawing: the red is given for the dark look too, and the glass is off.
layer=mac/AppIcon.icon/Assets; mkdir -p "$layer"
magick "$t/k.png" -resize x994 "$t/s.png"
magick -size 1024x1024 xc:none "$t/s.png" -gravity northwest -geometry "+$((1024 - $(magick identify -format %w "$t/s.png") + 51))+123" -compose over -composite -strip "PNG32:$layer/knight.png"
fill='{ "solid": "srgb:0.90980,0.26275,0.16471,1.00000" }'
cat > mac/AppIcon.icon/icon.json <<J
{
  "fill-specializations": [{ "value": $fill }, { "appearance": "dark", "value": $fill }],
  "groups": [
    {
      "layers": [{ "glass": false, "image-name": "knight.png", "name": "knight" }],
      "shadow": { "kind": "none", "opacity": 0.5 },
      "specular": false,
      "translucency": { "enabled": false, "value": 0.5 }
    }
  ],
  "supported-platforms": { "squares": ["macOS"] }
}
J
# the Mac's grid: 824 of 1024, with the shadow every icon in the Dock carries
magick "$t/round.png" -resize 824x824 "$t/824.png"
magick -size 1024x1024 xc:none "$t/824.png" -gravity center -composite \( +clone -background black -shadow 30x10+0+10 \) +swap -background none -layers merge +repage -gravity center -extent 1024x1024 "PNG32:mac/icon.png"
magick "$t/round.png" -resize 512x512 -strip public/icon-512.png
magick "$t/round.png" -resize 192x192 -strip public/icon-192.png
# a launcher may cut this one to a circle: the face stays inside it
magick "$t/k.png" -resize x430 "$t/s.png"
magick -size 512x512 "xc:$red" "$t/s.png" -gravity northwest -geometry "+$((512 - $(magick identify -format %w "$t/s.png") + 18))+92" -compose over -composite -strip PNG24:public/icon-maskable-512.png
