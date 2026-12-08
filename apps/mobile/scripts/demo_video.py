"""What the README's demo videos share (compose-demo.py: two phones; compose-mac-demo.py:
the Mac and a phone): W4's navy background, captions, title cards, rounded masks,
running ffmpeg, and lining a recording up with the steps that drove it."""
import subprocess
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

MOBILE = Path(__file__).resolve().parent.parent
LOGO = MOBILE.parent / "desktop/build/icon.png"
W, H, FPS = 1920, 1080, 30
FONT = "/System/Library/Fonts/SFNS.ttf"
X264 = ["-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p"]


def font(size, weight="Regular"):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def run(*args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def duration(video):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)], capture_output=True, text=True).stdout)


def probe_size(video):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(video)],
                         check=True, capture_output=True, text=True).stdout.strip().split(",")
    return int(out[0]), int(out[1])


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
    return ImageChops.screen(im, glow.filter(ImageFilter.GaussianBlur(170)))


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


def text_block(title, body, x, y, width, big=66, small=32):
    """A transparent layer with a big line and a smaller one under it."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    fb, fs = font(big, "Bold"), font(small)
    for line in wrap(d, title, fb, width):
        d.text((x, y), line, font=fb, fill=(255, 255, 255, 255))
        y += round(big * 1.2)
    y += 16
    for line in wrap(d, body, fs, width):
        d.text((x, y), line, font=fs, fill=(184, 194, 222, 255))
        y += round(small * 1.42)
    return im


def brand(x, y):
    """The W4 logo, its name and its line."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if LOGO.exists():
        im.alpha_composite(Image.open(LOGO).convert("RGBA").resize((88, 88)), (x, y))
    d = ImageDraw.Draw(im)
    d.text((x + 108, y + 16), "W4", font=font(44, "Bold"), fill=(255, 255, 255, 255))
    d.text((x + 108, y + 66), "Your people. Your agents. One place.", font=font(24), fill=(160, 172, 204, 255))
    return im


def card(bg, title, body):
    """A title or end card: the logo, a big line, smaller lines under it."""
    im = bg.convert("RGBA")
    d = ImageDraw.Draw(im)
    if LOGO.exists():
        im.alpha_composite(Image.open(LOGO).convert("RGBA").resize((180, 180)), ((W - 180) // 2, 250))
    big, small = font(84, "Bold"), font(36)
    d.text(((W - d.textlength(title, font=big)) / 2, 480), title, font=big, fill=(255, 255, 255, 255))
    for i, line in enumerate(body.split("\n")):
        d.text(((W - d.textlength(line, font=small)) / 2, 600 + i * 52), line, font=small, fill=(184, 194, 222, 255))
    return im.convert("RGB")


def still(png, seconds, out):
    """A card as a clip, fading in and out."""
    run("ffmpeg", "-y", "-loop", "1", "-t", str(seconds), "-i", str(png), "-vf",
        f"fps={FPS},format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st={seconds - 0.6}:d=0.6", *X264, str(out))


def concat(parts, out, tmp):
    (tmp / "parts.txt").write_text("".join(f"file '{p}'\n" for p in parts))
    run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(tmp / "parts.txt"), "-c", "copy", "-movflags", "+faststart", str(out))


def play_badge(poster_png, out_png, x, y, label):
    """The poster: a play button and a label."""
    poster = Image.open(poster_png).convert("RGBA")
    d = ImageDraw.Draw(poster)
    r = 44
    d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, 240))
    d.polygon([(x - 13, y - 22), (x - 13, y + 22), (x + 25, y)], fill=(16, 24, 44, 255))
    d.text((x + r + 22, y - 20), label, font=font(34, "Semibold"), fill=(255, 255, 255, 255))
    poster.convert("RGB").save(out_png, optimize=True)


def frames_of(video, fps=4, size=(48, 104)):
    """The video as small grey frames, `fps` a second."""
    w, h = size
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={fps},scale={w}:{h},format=gray", "-f", "rawvideo", "-"], check=True, capture_output=True).stdout
    n = len(raw) // (w * h)
    return [raw[i * w * h:(i + 1) * w * h] for i in range(n)]


# Steps after which the screen changes right away (the steps' clock marks when they finish).
CHANGES = ("go:", "room:", "layout:", "click:", "click-el:", "dialog-click:", "key:Enter", "msg-press:", "type:", "app-press:", "app-show:")


def step_of(entry):
    """The step a log line is about ("[ios] type:… → ok (3 ms)" → "type:… → ok (3 ms)")."""
    return entry["line"].split("] ", 1)[-1]


def offset(video, log, device, fps=10, size=(48, 104), within=(-3.0, 4.0)):
    """Seconds between the steps' clock and the video's: where the video's changes line up with the steps that change the screen.
    `within`: what's possible (the recorders start 2.5 s before the steps, a little later if slow to start)."""
    frames = frames_of(video, fps, size)
    change = [0] + [sum(abs(a - b) for a, b in zip(frames[i], frames[i - 1])) for i in range(1, len(frames))]
    top = max(change) or 1
    change = [c / top for c in change]
    events = [e["at"] for e in log if e.get("device", e.get("phone")) == device and "→ ok" in e["line"] and step_of(e).startswith(CHANGES)]

    def score(off):
        total = 0.0
        for t in events:
            a, b = int((t + off - 0.2) * fps), int((t + off + 0.8) * fps)
            if 0 <= a < len(change):
                total += max(change[a:max(a + 1, min(b, len(change)))])
        return total

    lo, hi = within
    best = max((round(lo + i * 0.05, 2) for i in range(int((hi - lo) / 0.05) + 1)), key=score)
    print(f"{device}: video − steps = {best} s ({len(events)} screen changes)")
    return best


# Steps whose screen change is big and immediate: anchors for a recording whose clock drifts.
ANCHORS = ("layout:", "app-show:", "app-press:", "wait-el:iframe", "room:", "go:")


class TimeMap:
    """Steps' clock → a video's: piecewise linear through anchors (the simulator's recorder
    drops still stretches, so one offset can't line a whole recording up)."""

    def __init__(self, points):
        self.points = sorted(points)

    def __call__(self, t):
        p = self.points
        if len(p) == 1 or t <= p[0][0]:
            return t + (p[0][1] - p[0][0])
        for (t0, v0), (t1, v1) in zip(p, p[1:]):
            if t <= t1:
                return v0 + (v1 - v0) * (t - t0) / (t1 - t0) if t1 > t0 else v1
        return t + (p[-1][1] - p[-1][0])


def time_map(video, log, device, guess, fps=10, size=(48, 104), reach=2.0, threshold=0.12):
    """Where each anchor step's change starts in the video, searched near where the last anchor
    says it should be; the map between them. `guess`: the overall offset to start from."""
    frames = frames_of(video, fps, size)
    change = [0] + [sum(abs(a - b) for a, b in zip(frames[i], frames[i - 1])) for i in range(1, len(frames))]
    top = max(change) or 1
    change = [c / top for c in change]
    points, off, last_v = [], guess, -1.0
    for e in log:
        if e.get("device", e.get("phone")) != device or "→ ok" not in e["line"] or not step_of(e).startswith(ANCHORS):
            continue
        t = e["at"]
        lo, hi = max(int((t + off - reach) * fps), int(last_v * fps) + 1, 1), min(int((t + off + reach) * fps), len(change))
        hit = next((i for i in range(lo, hi) if change[i] > threshold), None)
        if hit is None:
            continue
        v = hit / fps
        points.append((t, v))
        off, last_v = v - t, v
    if not points:
        points = [(0.0, guess)]
    print(f"{device}: {len(points)} anchors, offset {points[0][1] - points[0][0]:+.2f} s → {points[-1][1] - points[-1][0]:+.2f} s")
    return TimeMap(points)


def when(log, device, needle, after=0.0):
    """The time (s, steps' clock) of the first finished step on `device` starting with `needle`, after `after`."""
    for e in log:
        if e.get("device", e.get("phone")) == device and e["at"] >= after and "→" in e["line"] and step_of(e).startswith(needle):
            return e["at"]
    raise SystemExit(f"no step {needle!r} on the {device} timeline")
