# tools

## build-images.sh
Regenerates the responsive image derivatives in `images/opt/` from the masters
in `images/`. Widths come from the CSS slot each image occupies, at 1x and 2x.
Masters are never modified.

    bash tools/build-images.sh

## Rulebook PDF

The rulebook masters live in Google Drive and are not in this repo. Both source
versions are page images with **no embedded text** — 150 dpi (41 MB, too heavy
to serve) and 75 dpi (9.7 MB, page images only 584 px, hard to read).

`rulebook.pdf` at the site root is generated from the 150 dpi master: each page
is re-rendered at 1500 px and embedded as a JPEG. 6.2 MB, and sharper than the
75 dpi version at two thirds the size.

To rebuild from a new master:

    swiftc -O tools/renderpdf.swift -o /tmp/renderpdf
    /tmp/renderpdf master.pdf /tmp/pages 1500 0.52
    python3 tools/buildpdf.py /tmp/pages rulebook.pdf 1217 1216

The last two arguments are the source MediaBox in points. `renderpdf` prints the
rendered page size; `buildpdf.py` embeds the JPEGs as DCTDecode streams, which
CoreGraphics will not do on its own (it re-encodes to Flate, which is much
larger for this artwork).

If the rulebook is ever re-exported **with real text**, use that directly
instead — it would be accessible to screen readers and indexable by Google,
which no image-only version can be.

## Rulebook sources

The authoritative source is the **final print files** — one JPEG per page,
2432x2432, CMYK, as supplied to the manufacturer. `rulebook.pdf` and every
diagram on `rules.html` are generated from those.

Two earlier sources are NOT authoritative and should not be used again:
a `Rulebook.docx` (an older draft) and a pre-production sample PDF. Both
disagree with the print on rules that matter — Defense sits bottom right, not
top right; the deactivate number is red, not yellow; and the final adds player
elimination, Trap player-count icons, ability keywords and a Barricade
clarification that neither earlier source contains.

One known error in the printed rulebook: page 6 says a Trap's purchase cost is
in the top left. On the final cards it is in the top right. `rules.html` states
the correct position and notes the discrepancy.

## Rules page diagrams

`images/rules/p*.jpg` are page renders from the 150 dpi rulebook master, used as
figures on `rules.html`. Regenerate with `tools/renderpdf.swift`, then downsize:

    /tmp/renderpdf master.pdf /tmp/pages 2000 0.85
    for p in 03 04 06 08 09 10 12 13 14 15 16 17; do
      for w in 700 1200; do
        sips --resampleWidth $w -s format jpeg -s formatOptions 78 \
          /tmp/pages/p$p.jpg --out images/rules/p$p-$w.jpg
      done
    done

`images/rules/p03-120.jpg` is the same Set Up page at the 56 px size the
`/links/` row thumbnail uses. It is not in `images/opt/`, so clearing that
folder does not take it with it. Rebuild it from the 1200 px render:

    sips --resampleWidth 120 -s format jpeg -s formatOptions 80 \
      images/rules/p03-1200.jpg --out images/rules/p03-120.jpg

`tools/ocr.swift` OCRs those renders via the macOS Vision framework — that is how
the text on `rules.html` was recovered, since the master carries no text layer.

## Misfits swap guide cards

`/misfits/` shows each base-game card beside the Misfits card that replaces
it. The images come from the manufacturer print files, which carry bleed.
`tools/build-misfits.sh` crops the bleed (derived from each file's pixel size,
see the script header), converts CMYK to sRGB and writes 240 and 480 px JPEGs
to `images/misfits/`. The print masters are not committed.

    bash tools/build-misfits.sh                       # lists the filenames it expects
    bash tools/build-misfits.sh /path/to/print-files

The pairings on the page come from Erick's swap sheet, not from the artwork.

The print masters live in `../misfits-print-files/` (next to the repo, not in
it), under their original names. `rune-zoom-420.jpg` is a hand crop of the
Mailman swap card's top right corner (84 px square at x 664, y 0 of the
trimmed card, enlarged to 420).

## Cursed Awakened art (/zo2/)

The `ZO2_*` masters in `images/` are flattened JPEGs, not PNGs. The sources are
print-resolution unreleased art on transparency, and PNG is the wrong format
for painted character art at these sizes: the five together came to 2.4 MB at
2x against a 1.5 MB budget for the page. Each one is composited onto the exact
background colour of the panel it sits on, which leaves the alpha channel with
nothing to carry.

`build-images.sh` cannot do that itself. It keeps a PNG master a PNG by design,
and its `>jpg` override is reserved for art that is already full-bleed. So the
flattening runs first, in `../prepare-zo2-art.py` (next to the repo, not in it,
like `../misfits-print-files/`), and only the web-sized masters it writes are
committed.

    python3 ../prepare-zo2-art.py     # writes images/ZO2_*.jpg
    bash tools/build-images.sh        # writes images/opt/ZO2_*-NNN.jpg

If `--white`, `--paper` or the charcoal band colour change in `styles.css`,
re-run the first step or the art grows a visible rectangle.
