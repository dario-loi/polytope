"""Rewrite Ultra with correct glyph bounding boxes.

The upstream Ultra (via @fontsource/ultra) records bounding boxes 2 units too narrow for
e, ae, oe, and the accented e's. Firefox's font sanitizer corrects them on every load and
logs "glyf: Glyph bbox was incorrect" for each. This recomputes every glyph's bounds and
the head table's, and writes fonts/ultra-latin-400.woff2, which scripts/build.mjs ships
in place of the upstream file. Outlines, metrics, and kerning are unchanged.

Rerun after updating @fontsource/ultra:
    python3 -m pip install fonttools brotli
    python3 scripts/fix-ultra.py
"""
from pathlib import Path

from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
src = root / "node_modules/@fontsource/ultra/files/ultra-latin-400-normal.woff2"
out = root / "fonts/ultra-latin-400.woff2"

font = TTFont(src, recalcBBoxes=True)
glyf = font["glyf"]
fixed = []
for name in font.getGlyphOrder():
    glyph = glyf[name]
    if glyph.numberOfContours == 0:
        continue
    before = (glyph.xMin, glyph.yMin, glyph.xMax, glyph.yMax)
    glyph.recalcBounds(glyf)
    if before != (glyph.xMin, glyph.yMin, glyph.xMax, glyph.yMax):
        fixed.append(name)
font.flavor = "woff2"
out.parent.mkdir(exist_ok=True)
font.save(out)
print(f"fixed {len(fixed)} glyph boxes ({', '.join(fixed) or 'none'}) -> {out.relative_to(root)}")
