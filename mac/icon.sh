#!/bin/bash
# The app's icon in every size, from the owner's own drawing, mac/neigh.png: bash mac/icon.sh
# A portrait: the horse's face as large as the tile takes, its body running off the edge. His strokes as he drew them,
# a little bolder so they last at Dock size, and more where the icon is tiny. Needs ImageMagick.
set -euo pipefail
cd "$(dirname "$0")/.."
ink='#d3d3d3' ground='#121212'
t="$(mktemp -d /private/tmp/open-chess-icon.XXXXXX)"; trap 'rm -rf "$t"' EXIT
# the grey lines as a mask; the hairlines his drawing app left behind are fainter than any stroke, and go
magick mac/neigh.png -colorspace Gray -level 7.06%,82.7% "$t/all.png"
magick "$t/all.png" -threshold 30% -morphology Dilate Disk:2 "$t/keep.png"
magick "$t/all.png" "$t/keep.png" -compose multiply -composite "$t/lines.png"
# what stands left of the horse is the last stroke of his NEIGH
magick "$t/lines.png" -fill black -draw 'rectangle 0,0 864,1577' "$t/lines.png"
portrait() { # crop bolder out: a square of the drawing, its strokes in their grey on nothing
  magick "$t/lines.png" -crop "$1" +repage -morphology Dilate "Disk:$2" -resize 1024x1024 "$t/m.png"
  magick -size 1024x1024 "xc:$ink" "$t/m.png" -alpha off -compose CopyOpacity -composite -strip "PNG32:$3"
}
tile() { # in out: the drawing on its ground
  magick -size 1024x1024 "xc:$ground" "$1" -compose over -composite "PNG24:$2"
}
round() { # in size out
  magick -size "$2x$2" xc:black -fill white -draw "roundrectangle 0,0 $(($2 - 1)),$(($2 - 1)) $(($2 * 225 / 1000)),$(($2 * 225 / 1000))" "$t/r.png"
  magick "$1" -resize "$2x$2" "$t/r.png" -alpha off -compose CopyOpacity -composite -strip "PNG32:$3"
}
face=700x700+778+296
portrait $face 2 "$t/face.png"; tile "$t/face.png" "$t/tile.png"
portrait $face 7 "$t/bold.png"; tile "$t/bold.png" "$t/small.png"
# macOS 26 draws the tile itself from a colour and a layer, with a look of its own on a Mac with dark icons unless
# that is given too; the glass it puts on a drawing is off
layer=mac/AppIcon.icon/Assets; mkdir -p "$layer"
cp "$t/face.png" "$layer/horse.png"
fill='{ "solid": "srgb:0.07059,0.07059,0.07059,1.00000" }'
cat > mac/AppIcon.icon/icon.json <<J
{
  "fill-specializations": [{ "value": $fill }, { "appearance": "dark", "value": $fill }],
  "groups": [
    {
      "layers": [{ "glass": false, "image-name": "horse.png", "name": "horse" }],
      "shadow": { "kind": "none", "opacity": 0.5 },
      "specular": false,
      "translucency": { "enabled": false, "value": 0.5 }
    }
  ],
  "supported-platforms": { "squares": ["macOS"] }
}
J
# the plain icon, for a build without Xcode: the Mac's grid is 824 of 1024
round "$t/tile.png" 824 "$t/824.png"
magick -size 1024x1024 xc:none "$t/824.png" -gravity center -composite -strip PNG32:mac/icon.png
round "$t/tile.png" 512 public/icon-512.png
# the corner of the app shows this one 30 pixels wide
round "$t/small.png" 192 public/icon-192.png
# a launcher may cut this one to a circle, so the face stands further in
portrait 860x860+690+230 6 "$t/far.png"; tile "$t/far.png" "$t/far-tile.png"
magick "$t/far-tile.png" -resize 512x512 -strip PNG24:public/icon-maskable-512.png
