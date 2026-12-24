#!/bin/bash
# The app's icon in every size, from the owner's own drawing, mac/neigh.png: bash mac/icon.sh
# His strokes as he drew them, a little bolder so they last at Dock size; where the icon is tiny, the horse without
# its NEIGH. Needs ImageMagick.
set -euo pipefail
cd "$(dirname "$0")/.."
ink='#d3d3d3' ground='#121212'
t="$(mktemp -d /private/tmp/open-chess-icon.XXXXXX)"; trap 'rm -rf "$t"' EXIT
# the grey lines as a mask; the hairlines his drawing app left behind are fainter than any stroke, and go
magick mac/neigh.png -colorspace Gray -level 7.06%,82.7% "$t/all.png"
magick "$t/all.png" -threshold 30% -morphology Dilate Disk:2 "$t/keep.png"
magick "$t/all.png" "$t/keep.png" -compose multiply -composite "$t/lines.png"
strokes() { # crop bolder out: the strokes in their grey, on nothing
  magick "$t/lines.png" -crop "$1" +repage -trim +repage -bordercolor black -border 40 -morphology Dilate "Disk:$2" -trim +repage "$t/m.png"
  magick -size "$(magick identify -format %wx%h "$t/m.png")" "xc:$ink" "$t/m.png" -alpha off -compose CopyOpacity -composite "PNG32:$3"
}
strokes 1656x1578+0+0 5 "$t/whole.png"
strokes 700x1000+860+300 6 "$t/horse.png"
tile() { # drawing fit out: 1024 square of ground with the drawing in the middle, inside a fit x fit box
  magick -size 1024x1024 "xc:$ground" \( "$1" -resize "$2x$2" \) -gravity center -compose over -composite "PNG24:$3"
}
round() { # in size out
  magick -size "$2x$2" xc:black -fill white -draw "roundrectangle 0,0 $(($2 - 1)),$(($2 - 1)) $(($2 * 225 / 1000)),$(($2 * 225 / 1000))" "$t/r.png"
  magick "$1" -resize "$2x$2" "$t/r.png" -alpha off -compose CopyOpacity -composite -strip "PNG32:$3"
}
tile "$t/whole.png" 900 "$t/tile.png"; tile "$t/horse.png" 800 "$t/small.png"
# macOS 26 draws the tile itself from a colour and a layer, with a look of its own on a Mac with dark icons unless
# that is given too; the glass it puts on a drawing is off
layer=mac/AppIcon.icon/Assets; mkdir -p "$layer"
magick -size 1024x1024 xc:none \( "$t/whole.png" -resize 900x900 \) -gravity center -compose over -composite -strip "PNG32:$layer/neigh.png"
fill='{ "solid": "srgb:0.07059,0.07059,0.07059,1.00000" }'
cat > mac/AppIcon.icon/icon.json <<J
{
  "fill-specializations": [{ "value": $fill }, { "appearance": "dark", "value": $fill }],
  "groups": [
    {
      "layers": [{ "glass": false, "image-name": "neigh.png", "name": "neigh" }],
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
# a launcher may cut this one to a circle
magick -size 1024x1024 "xc:$ground" \( "$t/horse.png" -resize 620x620 \) -gravity center -compose over -composite -resize 512x512 -strip PNG24:public/icon-maskable-512.png
