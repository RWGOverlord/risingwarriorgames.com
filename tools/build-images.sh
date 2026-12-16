#!/bin/bash
#
# Generates the responsive image derivatives referenced by the site.
#
# Source masters live in images/ and are never modified. Output goes to
# images/opt/ as <basename>-<width>.<ext> and is safe to delete and rebuild.
#
# Uses only sips (macOS built-in), so PNG masters stay PNG and JPEG masters
# stay JPEG. Widths come from the CSS slot each image occupies, at 1x and 2x;
# see the table in tools/README.md.
#
# Usage:  bash tools/build-images.sh

set -euo pipefail

cd "$(dirname "$0")/.."
SRC="images"
OUT="images/opt"
JPEG_QUALITY=82

mkdir -p "$OUT"

# "<file>[>jpg]  <width> <width> ..."  — widths the site actually requests.
#
# A ">jpg" marker forces a PNG master to JPEG. Only used for art that is
# verified full-bleed (its own background fills the frame), so there is no
# transparency to lose. Every other PNG keeps its alpha — the product
# mockups, card fans and logos all sit on tinted panels and need it.
TARGETS=(
  # header / footer marks
  "RWG_Name_Logo.png            180 270"
  "RISING_LOGO_VECTOR.png       120 220 440"

  # index hero + game card
  "Full_Layout_1.jpg            300 520 560 760 1000"
  "KS_Main_1x1.png>jpg          560 760 1000"

  # ZO hero
  "Zombie_Overlord_Title_Horizontal.png  560 760 1040"
  "Box_with_cards.jpg           560 760 1020"

  # ZO premise + pillars
  "Horde_Cover.png>jpg          560 760 1020"
  "Survivor_Cards.jpg           560 760 1020"
  "Trap_Cards.jpg               560 760 1020"
  "Unique_Survivor_Horde.png>jpg  560 760 1020"

  # ZO gallery (4-up desktop, 2-up mobile)
  "Action_Cards.png             300 520"
  "Survivors_Grouped.png        300 520"
  "layout_2.jpg                 300 520"

  # editions (3-up desktop, 1-up mobile)
  "Gold_Trim_Thematic_MockUp.png  400 700"
  "Premium_Product.png           400 700"
  "Battlefield_Product.png       400 700"
  # Horde Bundle: store card (400 700) and its own feature section (1000)
  "Horde_Bundle.png              400 700 1000"

  # add-ons (3-up desktop, 1-up mobile)
  "mini_expansion.png           360 620"
  "Playmats.png                 360 620"
  # The card fan on the "Extras only" card in step 1. Same slot as the two
  # box shots beside it, so the same widths.
  "Mini_Expansion_Holiday.png   400 700"
  "Trackers_Addon.png           360 620"

  # order panel: the three edition cards. These masters are prepared by
  # tools/prepare-item-art.py, which trims each product out of its white
  # surround so the three render at a matching size under object-fit:contain.
  "Core_Edition.png             400 700"
  "Horde_Edition.png            400 700"
  "Overlord_Bundle.png          400 700"

  # order panel: playmat thumbnails (132px slot, so 240 is 2x and 480 is 3x)
  # and the close-up the thumbnail opens (up to 1400, just under the 1482
  # master). JPEG: the mats are full-bleed dark art with nothing transparent,
  # and a 1400px PNG of it runs about ten times the size.
  "Mat_Night_1.png>jpg          240 480 900 1400"
  "Mat_Night_2.png>jpg          240 480 900 1400"
  "Mat_Night_3.png>jpg          240 480 900 1400"
  "Mat_Night_4.png>jpg          240 480 900 1400"
  "Mat_Board.png>jpg            240 480 900 1400"

  # playthrough poster
  "ZO_Playthrough_Poster.jpg    640 1280"

  # how to play poster: the facade image on rules.html, and the same frame
  # that is set as the video's thumbnail on YouTube.
  "HowToPlay_Poster.jpg         640 1280"

  # launch video poster
  "Video_Cover.png>jpg          640 1100"

  # creator portrait. NOTE: images/creator.png is actually an AVIF file with a
  # .png extension, so it must be re-encoded rather than served directly.
  "creator.png>jpg              240 480"

  # artist credit. Chino_Portrait.png is a square centre crop of Chino.png,
  # the artist's self-portrait as one of the game's zombies. Stays PNG: the
  # character sits on transparency, not a background.
  "Chino_Portrait.png           120 240 420"

  # Cursed Awakened (/zo2/). ZO2_Box_Mock.png is the box render trimmed to
  # its own edges, so it sits on transparency with no surround of its own.
  # The /links/ row thumb renders it at 56px under object-fit:contain, which
  # is why 120 is enough and why this one stays PNG.
  "ZO2_Box_Mock.png             120"

  # The rest of /zo2/ comes from tools/prepare-zo2-art.py, which composites
  # each piece onto the background colour of the panel it sits on and writes
  # a JPEG master. They are JPEG rather than PNG on purpose: these are
  # painted character art at 300 to 880px, where PNG ran 2.4 MB for the set
  # at 2x against a 1.5 MB budget for the page. Read that script before
  # changing a width or a background here.
  "ZO2_Box_Hero.jpg             440 880"
  # The same box on the home page announcement band, composited onto the
  # charcoal instead of white. Same slot size, so the same two widths. It
  # must not be served on any other background.
  "ZO2_Box_Dark.jpg             440 880"
  "ZO2_Title.jpg                320 640"
  "ZO2_Pylon.jpg                200 400"
  "ZO2_Priest.jpg               300 600"
  "ZO2_Ferryman.jpg             300 600"
  # The two playable Overlords, 2-up on the charcoal band and stacked on a
  # phone. Both are built onto that band's colour and faded into it at the
  # edges, so they must not be served on any other background.
  "ZO2_Lord_A.jpg               480 880"
  "ZO2_Lord_B.jpg               480 880"
  # Social card only, never placed in the page.
  "ZO2_Box_Cover.jpg            1200"
  # The same cover art cut off above the band that prints the player count,
  # playtime and age, for the second card in the home page games section.
  # See prepare-zo2-art.py for why the cut is where it is. That slot is the
  # same 484px one the Zombie Overlord card uses, so the same widths.
  "ZO2_Card.jpg                 560 760 1000"

  # og:image / twitter:image — flattened to JPEG because several social
  # scrapers composite PNG alpha onto black
  "Gold_Trim_Thematic_MockUp.png>jpg  1200"
  "Premium_Product.png>jpg            1200"
  "Horde_Bundle.png>jpg               760 1200"
)

srcbytes=0
outbytes=0

for row in "${TARGETS[@]}"; do
  # shellcheck disable=SC2206
  parts=($row)
  spec="${parts[0]}"
  widths=("${parts[@]:1}")

  # split the optional ">jpg" format override off the filename
  file="${spec%%>*}"
  force=""
  [ "$spec" != "$file" ] && force="${spec##*>}"

  src="$SRC/$file"

  if [ ! -f "$src" ]; then
    echo "  !! missing master: $src" >&2
    continue
  fi

  base="${file%.*}"
  ext="${file##*.}"
  [ -n "$force" ] && ext="$force"
  srcw=$(sips -g pixelWidth "$src" | awk -F': ' '/pixelWidth/{print $2}')
  srcbytes=$((srcbytes + $(stat -f %z "$src")))

  for w in "${widths[@]}"; do
    # never upscale past the master
    if [ "$w" -gt "$srcw" ]; then
      echo "  -- $file: skipping ${w}w (master is only ${srcw}w)"
      continue
    fi

    dest="$OUT/$base-$w.$ext"

    if [ "$ext" = "jpg" ] || [ "$ext" = "jpeg" ]; then
      sips --resampleWidth "$w" -s format jpeg -s formatOptions "$JPEG_QUALITY" \
        "$src" --out "$dest" >/dev/null
    else
      sips --resampleWidth "$w" -s format png "$src" --out "$dest" >/dev/null
    fi

    outbytes=$((outbytes + $(stat -f %z "$dest")))
    printf "  %-44s %5sw  %7s\n" "$base-$w.$ext" "$w" "$(du -h "$dest" | cut -f1 | tr -d ' ')"
  done
done

echo
printf "masters:     %6.1f MB\n" "$(echo "scale=3; $srcbytes/1048576" | bc)"
printf "derivatives: %6.1f MB (all widths combined)\n" "$(echo "scale=3; $outbytes/1048576" | bc)"
