"""Renders assets/icon.png — the 512px raster icon used by plugin storefronts.

The in-DSH icon is icon.svg (vector). Marketplaces accept raster only, so this
script draws the same mark with Pillow and is kept here to regenerate the PNG:

    python assets/icon.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 512
BG = (11, 17, 32, 255)        # #0b1120
TILE = (31, 41, 55, 255)      # #1f2937
ACCENT = (34, 211, 238, 255)  # #22d3ee
GLYPH = (8, 13, 24, 255)      # #080d18

TILES = [(x, y) for y in (0, 1) for x in (0, 1, 2)]
TILE_W, TILE_H, GAP = 120, 120, 20


def render() -> Image.Image:
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=104, fill=BG)

    grid_w = 3 * TILE_W + 2 * GAP
    grid_h = 2 * TILE_H + GAP
    left = (SIZE - grid_w) // 2
    top = 88

    for x, y in TILES:
        box = [
            left + x * (TILE_W + GAP),
            top + y * (TILE_H + GAP),
            left + x * (TILE_W + GAP) + TILE_W,
            top + y * (TILE_H + GAP) + TILE_H,
        ]
        # Bottom-right cell is the active skill.
        active = (x, y) == (2, 1)
        draw.rounded_rectangle(box, radius=26, fill=ACCENT if active else TILE)
        if active:
            inset = 36
            draw.rounded_rectangle(
                [box[0] + inset, box[1] + inset, box[2] - inset, box[3] - inset],
                radius=16,
                fill=GLYPH,
            )
        else:
            # Small glyph bar suggests a file line.
            draw.rounded_rectangle(
                [box[0] + 26, box[1] + 54, box[2] - 26, box[1] + 74],
                radius=10,
                fill=(148, 163, 184, 255),
            )

    # "@" hint: a ring with a tail, centred below the badge grid.
    cx, cy, r = 256, 438, 48
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ACCENT, width=16)
    draw.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=ACCENT)
    draw.line([cx + 34, cy + 34, cx + 66, cy + 66], fill=ACCENT, width=16)
    return image


if __name__ == "__main__":
    out = Path(__file__).with_name("icon.png")
    render().save(out)
    print(f"wrote {out} ({out.stat().st_size} bytes)")