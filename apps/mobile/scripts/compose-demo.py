#!/usr/bin/env python3
"""The README's phone demo video, from demo-phones.mjs's recordings.

Both screens side by side (iPhone and Android, in rounded frames) on W4's navy,
the story told on the left, scene by scene: cut at the steps demo-phones.mjs
logged, waits sped up, captions fading in and out, a title and an end card.

    python3 apps/mobile/scripts/compose-demo.py [.harness/demo] [docs/screenshots]

Writes phones-demo.mp4 and phones-demo-poster.png. Needs ffmpeg and Pillow.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

MOBILE = Path(__file__).resolve().parent.parent
DEMO = Path(sys.argv[1]) if len(sys.argv) > 1 else MOBILE / ".harness/demo"
DOCS = Path(sys.argv[2]) if len(sys.argv) > 2 else MOBILE.parent.parent / "docs/screenshots"
LOGO = MOBILE.parent / "desktop/build/icon.png"
W, H, FPS = 1920, 1080, 30
PHONE_H = 900
TOP = 70
GAP = 70
RIGHT = 120
FONT = "/System/Library/Fonts/SFNS.ttf"

# Each scene: from one step to another (on either phone's timeline), how much faster
# than real time, and what the left side says.
SCENES = [
    ("iphone", "shot:m01-home", -3.0, "iphone", "type:Search people", 0.3, 1.0,
     "Two people. Two phones.", "Maya is on an iPhone, Ben on Android. The same W4."),
    ("iphone", "type:Search people", 0.0, "android", "shot:b03-accepted", 1.0, 1.5,
     "She invites him.", "Maya finds Ben by his email and adds him. He accepts on his phone."),
    ("iphone", "shot:m03-friends", 0.0, "iphone", "sent", 1.5, 1.3,
     "A conversation, with an agent in it.", "Maya starts “Lisbon weekend” with Ben, and Noa, her agent."),
    ("android", "wait:Lisbon in May?", -1.0, "iphone", "shot:m06-sees-ben", 0.0, 1.0,
     "End-to-end encrypted.", "iPhone to Android: only the people in it, and the agent they invited, can read it."),
    ("iphone", "shot:m06-sees-ben", 0.0, "android", "wait-el:iframe[title]", 0.0, 3.0,
     "Ben asks Noa.", "Noa reads only the conversations it's in. It reacts, then gets to work."),
    ("android", "wait-el:iframe[title]", 0.0, "iphone", "layout:chat", 0.0, 1.0,
     "Agents answer with apps.", "One shortlist, live on both phones: compare, like, ask."),
    ("iphone", "layout:chat", 0.0, "iphone", "shot:m08-reacted", 2.0, 1.2,
     "Everything from the Mac.", "Reactions, replies, threads, calls, websites and passwords, on your phone too."),
]


def font(size, weight="Regular"):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def run(*args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def probe_size(video):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(video)],
                         check=True, capture_output=True, text=True).stdout.strip().split(",")
    return int(out[0]), int(out[1])


def layout(sizes):
    """Where each phone goes: scaled to PHONE_H, side by side, right-aligned."""
    widths = [round(w * PHONE_H / h / 2) * 2 for w, h in sizes]
    x2 = W - RIGHT - widths[1]
    x1 = x2 - GAP - widths[0]
    return [(x1, TOP, widths[0], PHONE_H), (x2, TOP, widths[1], PHONE_H)]


def frames(boxes, labels):
    """Shadows, bezels and labels, drawn under the videos (one RGBA layer)."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for x, y, w, h in boxes:
        sd.rounded_rectangle((x - 10, y + 24, x + w + 10, y + h + 44), radius=64, fill=(0, 0, 0, 150))
    layer = Image.alpha_composite(layer, shadow.filter(ImageFilter.GaussianBlur(28)))
    d = ImageDraw.Draw(layer)
    small = font(26, "Semibold")
    for (x, y, w, h), label in zip(boxes, labels):
        d.rounded_rectangle((x - 12, y - 12, x + w + 12, y + h + 12), radius=60, fill=(14, 16, 22, 255), outline=(70, 76, 96, 255), width=2)
        tw = d.textlength(label, font=small)
        d.text((x + (w - tw) / 2, y + h + 30), label, font=small, fill=(196, 204, 226, 255))
    return layer


def mask(w, h, radius=48):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    return m


def wrap(d, text, f, width):
    words, lines, line = text.split(), [], ""
    for word in words:
        trial = f"{line} {word}".strip()
        if d.textlength(trial, font=f) > width and line:
            lines.append(line)
            line = word
        else:
            line = trial
    return lines + ([line] if line else [])


def caption(title, body, left_edge):
    """The story on the left: logo, a big line, a smaller one."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x, width = 120, left_edge - 120 - 90
    big, small = font(66, "Bold"), font(32)
    y = 400
    for line in wrap(d, title, big, width):
        d.text((x, y), line, font=big, fill=(255, 255, 255, 255))
        y += 80
    y += 18
    for line in wrap(d, body, small, width):
        d.text((x, y), line, font=small, fill=(184, 194, 222, 255))
        y += 46
    return im


def brand(left_edge):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if LOGO.exists():
        logo = Image.open(LOGO).convert("RGBA").resize((88, 88))
        im.alpha_composite(logo, (120, 120))
    d = ImageDraw.Draw(im)
    d.text((228, 136), "W4", font=font(44, "Bold"), fill=(255, 255, 255, 255))
    d.text((228, 186), "Your people. Your agents. One place.", font=font(24), fill=(160, 172, 204, 255))
    return im


def card(bg, title, body):
    im = bg.convert("RGBA")
    d = ImageDraw.Draw(im)
    if LOGO.exists():
        logo = Image.open(LOGO).convert("RGBA").resize((180, 180))
        im.alpha_composite(logo, ((W - 180) // 2, 250))
    big, small = font(84, "Bold"), font(36)
    tw = d.textlength(title, font=big)
    d.text(((W - tw) / 2, 480), title, font=big, fill=(255, 255, 255, 255))
    for i, line in enumerate(body.split("\n")):
        lw = d.textlength(line, font=small)
        d.text(((W - lw) / 2, 600 + i * 52), line, font=small, fill=(184, 194, 222, 255))
    return im.convert("RGB")


def frames_of(video, fps=4, size=(48, 104)):
    """The video as small grey frames, `fps` a second (to find where the screenshots are)."""
    w, h = size
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={fps},scale={w}:{h},format=gray", "-f", "rawvideo", "-"], check=True, capture_output=True).stdout
    n = len(raw) // (w * h)
    return [raw[i * w * h:(i + 1) * w * h] for i in range(n)]


# Steps after which the screen changes right away (the steps' clock marks when they finish).
CHANGES = ("go:", "room:", "layout:", "click:", "click-el:", "dialog-click:", "key:Enter", "msg-press:", "type:")


def offset(video, log, phone, fps=10, size=(48, 104)):
    """Seconds between the steps' clock and the video's: where the video's changes line up with the steps that change the screen."""
    frames = frames_of(video, fps, size)
    change = [0] + [sum(abs(a - b) for a, b in zip(frames[i], frames[i - 1])) for i in range(1, len(frames))]
    top = max(change) or 1
    change = [c / top for c in change]
    events = [e["at"] for e in log if e["phone"] == phone and "→ ok" in e["line"] and e["line"].split("] ", 1)[-1].startswith(CHANGES)]

    def score(off):
        total = 0.0
        for t in events:
            a, b = int((t + off - 0.2) * fps), int((t + off + 0.8) * fps)
            if 0 <= a < len(change):
                total += max(change[a:max(a + 1, min(b, len(change)))])
        return total

    best = max((round(o * 0.05, 2) for o in range(-200, 300)), key=score)
    print(f"{phone}: video − steps = {best} s ({len(events)} screen changes)")
    return best


def when(log, phone, needle, after=0.0):
    """The time (s, since recording) of the first step line on `phone` starting with `needle`, after `after`."""
    for e in log:
        if e["phone"] == phone and e["at"] >= after and "→" in e["line"] and e["line"].split("] ", 1)[-1].startswith(needle):
            return e["at"]
    raise SystemExit(f"no step {needle!r} on the {phone} timeline")


def main():
    timeline = json.loads((DEMO / "timeline.json").read_text())
    log = timeline["log"]
    videos = {"iphone": DEMO / "iphone.mp4", "android": DEMO / "android.mp4"}
    sizes = [probe_size(videos["iphone"]), probe_size(videos["android"])]
    boxes = layout(sizes)
    # Each recording started a little before or after the steps' clock: found from the screenshots.
    lead = {
        "iphone": offset(videos["iphone"], log, "iphone"),
        "android": offset(videos["android"], log, "android"),
    }
    tmp = Path(tempfile.mkdtemp(prefix="w4-demo-"))
    bg = background()
    bg.save(tmp / "bg.png")
    over = Image.alpha_composite(frames(boxes, ["iPhone · Maya", "Android · Ben"]), brand(boxes[0][0]))
    over.save(tmp / "frames.png")
    for i, (x, y, w, h) in enumerate(boxes):
        mask(w, h).save(tmp / f"mask{i}.png")
    parts = []
    # Title card.
    card(bg, "Two phones, one conversation", "Maya on an iPhone, Ben on Android, and Noa, an agent.\nEnd-to-end encrypted.").save(tmp / "title.png")
    card(bg, "W4 on iPhone, Android and Mac", "Everything from the desktop, on your phone.\ngithub.com/OhadAssulin/w4").save(tmp / "end.png")
    for name, seconds in (("title", 3.5), ("end", 4.0)):
        out = tmp / f"{name}.mp4"
        run("ffmpeg", "-y", "-loop", "1", "-t", str(seconds), "-i", str(tmp / f"{name}.png"), "-vf", f"fps={FPS},format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st={seconds - 0.6}:d=0.6",
            "-c:v", "libx264", "-preset", "slow", "-crf", "20", str(out))
    parts.append(tmp / "title.mp4")
    for n, (pa, na, da, pb, nb, db, speed, title, body) in enumerate(SCENES):
        start = when(log, pa, na) + da
        end = when(log, pb, nb, start - 1) + db
        if end <= start:
            raise SystemExit(f"scene {n}: ends before it starts")
        length = (end - start) / speed
        caption(title, body, boxes[0][0]).save(tmp / f"cap{n}.png")
        out = tmp / f"scene{n}.mp4"
        (x1, y1, w1, h1), (x2, y2, w2, h2) = boxes
        fade = min(0.6, length / 4)
        graph = (
            f"[1:v]trim=start={start + lead['iphone']}:duration={end - start},setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={w1}:{h1},format=rgba[ip];"
            f"[ip][3:v]alphamerge[ipm];"
            f"[2:v]trim=start={start + lead['android']}:duration={end - start},setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={w2}:{h2},format=rgba[an];"
            f"[an][4:v]alphamerge[anm];"
            f"[6:v]format=rgba,fade=t=in:st=0:d={fade}:alpha=1,fade=t=out:st={length - fade}:d={fade}:alpha=1[cap];"
            f"[0:v][5:v]overlay=0:0[b0];[b0][ipm]overlay={x1}:{y1}[b1];[b1][anm]overlay={x2}:{y2}[b2];[b2][cap]overlay=0:0,format=yuv420p[v]"
        )
        run("ffmpeg", "-y",
            "-loop", "1", "-t", f"{length:.3f}", "-i", str(tmp / "bg.png"),
            "-i", str(videos["iphone"]), "-i", str(videos["android"]),
            "-loop", "1", "-t", f"{length:.3f}", "-i", str(tmp / "mask0.png"),
            "-loop", "1", "-t", f"{length:.3f}", "-i", str(tmp / "mask1.png"),
            "-loop", "1", "-t", f"{length:.3f}", "-i", str(tmp / "frames.png"),
            "-loop", "1", "-t", f"{length:.3f}", "-i", str(tmp / f"cap{n}.png"),
            "-filter_complex", graph, "-map", "[v]", "-t", f"{length:.3f}", "-r", str(FPS),
            "-c:v", "libx264", "-preset", "slow", "-crf", "20", str(out))
        parts.append(out)
        print(f"scene {n}: {start:.1f}–{end:.1f} s ×{speed} → {length:.1f} s  {title}")
        if n == 5:
            # The poster: both phones showing Noa's app.
            run("ffmpeg", "-y", "-ss", f"{min(length - 0.5, 3.0):.2f}", "-i", str(out), "-frames:v", "1", str(tmp / "poster.png"))
    parts.append(tmp / "end.mp4")
    (tmp / "parts.txt").write_text("".join(f"file '{p}'\n" for p in parts))
    DOCS.mkdir(parents=True, exist_ok=True)
    run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(tmp / "parts.txt"), "-c", "copy", "-movflags", "+faststart", str(DOCS / "phones-demo.mp4"))
    # The poster: a play button and "Watch the demo" under the story.
    poster = Image.open(tmp / "poster.png").convert("RGBA")
    d = ImageDraw.Draw(poster)
    total = sum(float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)], capture_output=True, text=True).stdout) for p in parts)
    cx, cy, r = 120 + 44, 760, 44
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, 240))
    d.polygon([(cx - 13, cy - 22), (cx - 13, cy + 22), (cx + 25, cy)], fill=(16, 24, 44, 255))
    d.text((cx + r + 22, cy - 20), f"Watch the demo · {round(total)} s", font=font(34, "Semibold"), fill=(255, 255, 255, 255))
    poster.convert("RGB").save(DOCS / "phones-demo-poster.png", optimize=True)
    print(f"wrote {DOCS / 'phones-demo.mp4'} and phones-demo-poster.png")


def background():
    """The navy gradient with two soft glows (blended like light: screen)."""
    im = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(im)
    top, bottom = (10, 20, 38), (30, 22, 62)
    for y in range(H):
        t = y / (H - 1)
        d.line([(0, y), (W, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)))
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    g = ImageDraw.Draw(glow)
    g.ellipse((1050, -250, 1950, 550), fill=(34, 60, 120))
    g.ellipse((-300, 640, 700, 1400), fill=(80, 44, 130))
    glow = glow.filter(ImageFilter.GaussianBlur(170))
    return ImageChops.screen(im, glow)


if __name__ == "__main__":
    main()
