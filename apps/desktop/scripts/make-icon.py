"""Draws the Web4 "W4" app icon: build/icon.png (1024px) and build/icon.icns (macOS).

Run from apps/desktop:  python3 scripts/make-icon.py   (needs Pillow; icns needs macOS iconutil)
"""
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SIZE, SS = 1024, 4  # final size, supersampling factor
FONT = ("/System/Library/Fonts/Supplemental/Avenir Next.ttc", 0)  # Avenir Next Bold
TOP, BOTTOM = (0x8A, 0x68, 0xB8), (0x45, 0x2D, 0x63)  # brand purple, light -> deep
OUT = Path(__file__).resolve().parent.parent / "build"


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def draw(full_bleed: bool = False) -> Image.Image:
    """macOS: rounded body on Apple's icon grid. iOS (full_bleed): a plain opaque square; iOS rounds it."""
    s = SIZE * SS
    inset, radius = (0, 0) if full_bleed else (100 * SS, 185 * SS)  # macOS grid: 824px body, ~22.5% corners
    # Diagonal gradient body.
    grad = Image.new("RGB", (s, s))
    px = ImageDraw.Draw(grad)
    for y in range(0, s, SS):
        px.rectangle([0, y, s, y + SS], fill=lerp(TOP, BOTTOM, y / s))
    mask = Image.new("L", (s, s), 0)
    if full_bleed:
        ImageDraw.Draw(mask).rectangle([0, 0, s, s], fill=255)
    else:
        ImageDraw.Draw(mask).rounded_rectangle([inset, inset, s - inset, s - inset], radius, fill=255)
    icon = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    icon.paste(grad, (0, 0), mask)

    # Soft top highlight.
    shine = Image.new("L", (s, s), 0)
    sd = ImageDraw.Draw(shine)
    for y in range(inset, s // 2, SS):
        sd.rectangle([0, y, s, y + SS], fill=round(34 * (1 - (y - inset) / (s // 2 - inset))))
    shine = Image.composite(shine, Image.new("L", (s, s), 0), mask)
    icon.alpha_composite(Image.merge("RGBA", (*[Image.new("L", (s, s), 255)] * 3, shine)))

    # "W4" wordmark, optically centred.
    font = ImageFont.truetype(FONT[0], (400 if full_bleed else 340) * SS, index=FONT[1])
    d = ImageDraw.Draw(icon)
    text, gap = ("W", "4"), -14 * SS
    widths = [d.textlength(t, font=font) for t in text]
    total = sum(widths) + gap
    box = d.textbbox((0, 0), "W4", font=font)
    x = (s - total) / 2
    y = (s - (box[3] - box[1])) / 2 - box[1] + 6 * SS
    for t, w in zip(text, widths):
        d.text((x, y), t, font=font, fill=(255, 255, 255, 255))
        x += w + gap
    return icon.resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    icon = draw()
    icon.save(OUT / "icon.png")
    # iOS: opaque, full-bleed (the system applies the rounded mask).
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
