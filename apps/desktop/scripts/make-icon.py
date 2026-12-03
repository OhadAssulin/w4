"""Draws the W4 app icons from the monoline W4 mark (navy on soft blue-grey).

  build/icon.png   1024 px, macOS rounded body on Apple's icon grid
  build/icon.icns  macOS (needs iconutil)
  build/icon-ios.png  1024 px, full bleed and opaque (iOS applies its own mask)

Run from apps/desktop:  python3 scripts/make-icon.py   (macOS: needs Pillow, Quick Look, iconutil)
"""
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

SIZE, SS = 1024, 4  # final size, supersampling factor
TOP, BOTTOM = (0xF6, 0xF8, 0xFB), (0xDD, 0xE6, 0xF0)  # soft blue-grey, light -> deeper
INK = (0x2A, 0x4D, 0x72)  # the mark's navy
OUT = Path(__file__).resolve().parent.parent / "build"

# The mark (same geometry as components/common/Logo.tsx), in a 1100 x 770 box.
STROKES = [[(80, 140), (190, 600), (366, 300), (462, 600), (832, 125)], [(848, 255), (848, 670)], [(566, 495), (1008, 495)]]
STROKE = 104
MARK_W, MARK_H = 1100, 770


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def mark_image(width: int) -> Image.Image:
    """The mark rendered from SVG by macOS (Quick Look / WebKit: true round caps and joins).

    Quick Look draws it on white, so opacity is recovered from how far each pixel is from white.
    """
    hexink = "#%02x%02x%02x" % INK
    big = width * 2
    paths = "".join(
        f'<path d="M{" L".join(f"{x} {y}" for x, y in st)}" fill="none" stroke="{hexink}" stroke-width="{STROKE}" stroke-linecap="round" stroke-linejoin="round"/>'
        for st in STROKES
    )
    # Quick Look thumbnails are square: centre the mark on a square canvas so nothing is clipped.
    pad = (MARK_W - MARK_H) / 2
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{big}" height="{big}" viewBox="0 {-pad} {MARK_W} {MARK_W}">{paths}</svg>'
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "mark.svg"
        src.write_text(svg)
        subprocess.run(["qlmanage", "-t", "-s", str(big), "-o", tmp, str(src)], check=True, capture_output=True)
        white = Image.open(Path(tmp) / "mark.svg.png").convert("L")
    alpha = white.point(lambda v: max(0, min(255, round((255 - v) * 255 / (255 - 77)))))
    box = alpha.getbbox()
    alpha = alpha.crop(box)
    mark = Image.new("RGBA", alpha.size, INK + (0,))
    mark.putalpha(alpha)
    return mark.resize((width, round(width * alpha.height / alpha.width)), Image.LANCZOS)


def draw(full_bleed: bool = False) -> Image.Image:
    s = SIZE * SS
    inset, radius = (0, 0) if full_bleed else (100 * SS, 185 * SS)
    grad = Image.new("RGB", (s, s))
    g = ImageDraw.Draw(grad)
    for y in range(0, s, SS):
        g.rectangle([0, y, s, y + SS], fill=lerp(TOP, BOTTOM, y / s))
    mask = Image.new("L", (s, s), 0)
    if full_bleed:
        ImageDraw.Draw(mask).rectangle([0, 0, s, s], fill=255)
    else:
        ImageDraw.Draw(mask).rounded_rectangle([inset, inset, s - inset, s - inset], radius, fill=255)
    icon = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    icon.paste(grad, (0, 0), mask)
    body = s - 2 * inset
    mark = mark_image(round(body * 0.62))
    icon.alpha_composite(mark, (round((s - mark.width) / 2), round((s - mark.height) / 2 + body * 0.01)))
    return icon.resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    icon = draw()
    icon.save(OUT / "icon.png")
    draw(full_bleed=True).convert("RGB").save(OUT / "icon-ios.png")
    if not shutil.which("iconutil"):
        return
    with tempfile.TemporaryDirectory() as tmp:
        iconset = Path(tmp) / "icon.iconset"
        iconset.mkdir()
        for base in (16, 32, 128, 256, 512):
            icon.resize((base, base), Image.LANCZOS).save(iconset / f"icon_{base}x{base}.png")
            icon.resize((base * 2, base * 2), Image.LANCZOS).save(iconset / f"icon_{base}x{base}@2x.png")
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(OUT / "icon.icns")], check=True)


if __name__ == "__main__":
    main()
