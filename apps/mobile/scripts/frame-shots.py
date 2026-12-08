#!/usr/bin/env python3
"""Phone screenshots in a row, each in a rounded frame with a caption under it,
on a transparent background (reads well on GitHub's light and dark themes).

    python3 apps/mobile/scripts/frame-shots.py out.png "Caption=shot.png" "Caption=shot.png" …
"""
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

PHONE_W = 330
GAP = 44
PAD = 40
FONT = "/System/Library/Fonts/SFNS.ttf"


def font(size, weight="Medium"):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def framed(shot: Image.Image) -> Image.Image:
    w = PHONE_W
    h = round(shot.height * w / shot.width)
    screen = shot.convert("RGB").resize((w, h), Image.LANCZOS)
    radius, bezel = 40, 9
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    out = Image.new("RGBA", (w + 2 * bezel, h + 2 * bezel), (0, 0, 0, 0))
    ImageDraw.Draw(out).rounded_rectangle((0, 0, out.width - 1, out.height - 1), radius=radius + bezel, fill=(18, 20, 26, 255), outline=(78, 84, 102, 255), width=2)
    out.paste(screen, (bezel, bezel), mask)
    return out


def main():
    out_path, items = sys.argv[1], [a.split("=", 1) for a in sys.argv[2:]]
    phones = [(caption, framed(Image.open(path))) for caption, path in items]
    ph = max(p.height for _, p in phones)
    cap_h = 64
    W = PAD * 2 + sum(p.width for _, p in phones) + GAP * (len(phones) - 1)
    H = PAD + ph + cap_h + PAD // 2
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    x = PAD
    for _, p in phones:
        sd.rounded_rectangle((x + 6, PAD + 18, x + p.width - 6, PAD + p.height + 10), radius=48, fill=(0, 0, 0, 90))
        x += p.width + GAP
    canvas = Image.alpha_composite(canvas, shadow.filter(ImageFilter.GaussianBlur(18)))
    d = ImageDraw.Draw(canvas)
    f = font(22)
    x = PAD
    for caption, p in phones:
        canvas.alpha_composite(p, (x, PAD))
        tw = d.textlength(caption, font=f)
        # Mid grey: readable on white and on GitHub's dark background.
        d.text((x + (p.width - tw) / 2, PAD + p.height + 22), caption, font=f, fill=(128, 134, 150, 255))
        x += p.width + GAP
    canvas.save(out_path, optimize=True)
    print(out_path, canvas.size)


if __name__ == "__main__":
    main()
