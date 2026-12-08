#!/usr/bin/env python3
"""The README's Mac ⇄ iPhone demo video, from demo-mac-phone.mjs's recordings.

The Mac's window and the iPhone side by side on W4's navy, the story above them,
scene by scene: cut at the steps the demo logged, waits sped up, captions fading
in and out, a title and an end card. The Mac's frames carry their times, so they
line up exactly; the iPhone's video is lined up by its screen changes.

    python3 apps/mobile/scripts/compose-mac-demo.py [.harness/demo-mac] [docs/screenshots]

Writes mac-phone-demo.mp4 and mac-phone-demo-poster.png. Needs ffmpeg and Pillow.
"""
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from demo_video import FPS, MOBILE, W, H, X264, TimeMap, background, brand, card, concat, duration, font, mask, offset, play_badge, probe_size, run, still, text_block, time_map, when

DEMO = Path(sys.argv[1]) if len(sys.argv) > 1 else MOBILE / ".harness/demo-mac"
DOCS = Path(sys.argv[2]) if len(sys.argv) > 2 else MOBILE.parent.parent / "docs/screenshots"
TOP = 235
MAC = (110, TOP, 1220, 763)

# Each scene: from one step to another (on either device's timeline), how much
# faster than real time, and what it says above the screens.
SCENES = [
    ("mac", "gate-open:mac-ready", -2.5, "mac", "sent", 1.5, 1.0,
     "Maya is on her Mac. Ben, on his iPhone.", "One conversation, “Castle weekend”, with Noa, Maya's agent, in it."),
    ("iphone", "type:Message everyone…=Palace please", -1.5, "iphone", "host:gate-open=asked", 0.5, 1.0,
     "Ben asks Noa.", "“Compare three palace hotels, with real photos, in an app.”"),
    ("iphone", "host:gate-open=asked", 0.5, "mac", "wait-el:iframe[title]", 0.0, 4.0,
     "Noa finds real photos.", "From Wikipedia and Wikimedia Commons, each one credited."),
    ("mac", "wait-el:iframe[title]", 0.0, "mac", "app-show:Like@Seteais", -0.3, 1.0,
     "The same app, on both screens.", "Real places and real photos, on the Mac and on the iPhone."),
    ("mac", "app-show:Like@Seteais", -0.3, "iphone", "app-show:Like@Seteais", 3.5, 1.0,
     "Maya likes Seteais on her Mac…", "…and Ben's phone shows it, right away."),
    ("iphone", "layout:chat", 0.0, "iphone", "layout:app", 0.0, 1.4,
     "They talk it over.", "“Over budget though. Óbidos? A real castle!”"),
    ("iphone", "layout:app", 0.0, "mac", "shot:m2-ben-liked", 0.0, 1.0,
     "Ben likes Óbidos on his phone…", "…and Maya sees it on her Mac."),
    ("mac", "type:Message everyone…=Óbidos it is", -0.5, "mac", "shot:m3-done", 0.0, 1.0,
     "Óbidos it is.", "One app, two devices, one decision. End-to-end encrypted."),
]


def mac_video(frames_dir, out):
    """The Mac's timed frames as a 30 fps video; returns when its first frame was taken (ms)."""
    frames = sorted(frames_dir.glob("*.jpg"), key=lambda p: int(p.stem))
    lines = []
    for a, b in zip(frames, frames[1:] + [frames[-1]]):
        lines.append(f"file '{a}'\nduration {max(0.04, (int(b.stem) - int(a.stem)) / 1000):.3f}\n")
    lines.append(f"file '{frames[-1]}'\n")
    listing = out.with_suffix(".txt")
    listing.write_text("".join(lines))
    run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-vf", f"fps={FPS},format=yuv420p", *X264, str(out))
    return int(frames[0].stem)


def boxes_for(phone_size):
    pw = round(phone_size[0] * MAC[3] / phone_size[1] / 2) * 2
    return MAC, (W - 110 - pw, TOP, pw, MAC[3])


def under(mac, phone):
    """Shadows, frames and labels, under the screens."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for (x, y, w, h), r in ((mac, 22), (phone, 58)):
        sd.rounded_rectangle((x - 8, y + 22, x + w + 8, y + h + 40), radius=r + 8, fill=(0, 0, 0, 150))
    layer = Image.alpha_composite(layer, shadow.filter(ImageFilter.GaussianBlur(26)))
    d = ImageDraw.Draw(layer)
    small = font(26, "Semibold")
    for (x, y, w, h), r, pad, label in ((mac, 14, 3, "Mac · Maya"), (phone, 50, 11, "iPhone · Ben")):
        d.rounded_rectangle((x - pad, y - pad, x + w + pad, y + h + pad), radius=r + pad, fill=(14, 16, 22, 255), outline=(70, 76, 96, 255), width=2)
        d.text((x + (w - d.textlength(label, font=small)) / 2, y + h + 22), label, font=small, fill=(196, 204, 226, 255))
    return Image.alpha_composite(layer, brand(W - 110 - 500, 58))


def over(mac):
    """The Mac window's traffic lights, over its screen (the capture leaves their place empty)."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x, y = mac[0] + 15, mac[1] + 15
    for i, c in enumerate(((255, 95, 87), (254, 188, 46), (40, 200, 64))):
        d.ellipse((x + i * 18, y, x + i * 18 + 11, y + 11), fill=c + (255,))
    return layer


def main():
    t = json.loads((DEMO / "timeline.json").read_text())
    # The recorded part only (older timelines also kept the setup's steps).
    log = [e for e in t["log"] if e.get("wall", t["t0"]) >= t["t0"]]
    tmp = Path(tempfile.mkdtemp(prefix="w4-mac-demo-"))
    mac_mp4 = tmp / "mac.mp4"
    first = mac_video(DEMO / "mac-frames", mac_mp4)
    # The Mac's frames carry their times; the simulator's clock drifts, so it gets a map.
    lead = (t["t0"] - first) / 1000
    if t.get("iphoneStarted"):
        # The recorder said when it started, and the ticker kept it from dropping time: exact.
        phone_time = TimeMap([(0.0, (t["t0"] - t["iphoneStarted"]) / 1000)])
    else:
        phone_time = time_map(DEMO / "iphone.mp4", log, "iphone", offset(DEMO / "iphone.mp4", log, "iphone"))
    print(f"mac: video − steps = {lead:.2f} s (from its frames' times)")
    mac, phone = boxes_for(probe_size(DEMO / "iphone.mp4"))
    bg = background()
    bg.save(tmp / "bg.png")
    under(mac, phone).save(tmp / "under.png")
    over(mac).save(tmp / "over.png")
    mask(mac[2], mac[3], 14).save(tmp / "mask0.png")
    mask(phone[2], phone[3], 50).save(tmp / "mask1.png")
    card(bg, "Pick a place together", "Maya on a Mac, Ben on an iPhone, and Noa:\none app that both of them change, live.").save(tmp / "title.png")
    card(bg, "W4 on Mac, iPhone and Android", "Your people. Your agents. One place.").save(tmp / "end.png")
    still(tmp / "title.png", 3.5, tmp / "title.mp4")
    still(tmp / "end.png", 4.0, tmp / "end.mp4")
    parts = [tmp / "title.mp4"]
    for n, (da, na, sa, db, nb, sb, speed, title, body) in enumerate(SCENES):
        start = when(log, da, na) + sa
        end = when(log, db, nb, start - 1) + sb
        if end <= start:
            raise SystemExit(f"scene {n}: ends before it starts")
        length = (end - start) / speed
        text_block(title, body, 110, 56, 1150, big=54, small=28).save(tmp / f"cap{n}.png")
        fade = min(0.6, length / 4)
        (x1, y1, w1, h1), (x2, y2, w2, h2) = mac, phone
        # The phone's part of the scene, in its own clock, played to last as long as the Mac's.
        p0, p1 = phone_time(start), phone_time(end)
        phone_speed = max(0.05, (p1 - p0) / length)
        graph = (
            f"[1:v]trim=start={start + lead}:duration={end - start},setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={w1}:{h1},format=rgba[m];[m][3:v]alphamerge[mm];"
            f"[2:v]trim=start={max(0.0, p0)}:duration={max(0.1, p1 - p0)},setpts=(PTS-STARTPTS)/{phone_speed},fps={FPS},scale={w2}:{h2},format=rgba[p];[p][4:v]alphamerge[pm];"
            f"[7:v]format=rgba,fade=t=in:st=0:d={fade}:alpha=1,fade=t=out:st={length - fade}:d={fade}:alpha=1[cap];"
            f"[0:v][5:v]overlay=0:0[b0];[b0][mm]overlay={x1}:{y1}[b1];[b1][pm]overlay={x2}:{y2}[b2];[b2][6:v]overlay=0:0[b3];[b3][cap]overlay=0:0,format=yuv420p[v]"
        )
        loop = lambda png: ["-loop", "1", "-t", f"{length:.3f}", "-i", str(png)]
        out = tmp / f"scene{n}.mp4"
        run("ffmpeg", "-y", *loop(tmp / "bg.png"), "-i", str(mac_mp4), "-i", str(DEMO / "iphone.mp4"),
            *loop(tmp / "mask0.png"), *loop(tmp / "mask1.png"), *loop(tmp / "under.png"), *loop(tmp / "over.png"), *loop(tmp / f"cap{n}.png"),
            "-filter_complex", graph, "-map", "[v]", "-t", f"{length:.3f}", "-r", str(FPS), *X264, str(out))
        parts.append(out)
        print(f"scene {n}: {start:.1f}–{end:.1f} s ×{speed} → {length:.1f} s  {title}")
        if n == 4:
            run("ffmpeg", "-y", "-ss", f"{max(0.0, length - 0.6):.2f}", "-i", str(out), "-frames:v", "1", str(tmp / "poster.png"))
    parts.append(tmp / "end.mp4")
    DOCS.mkdir(parents=True, exist_ok=True)
    concat(parts, DOCS / "mac-phone-demo.mp4", tmp)
    play_badge(tmp / "poster.png", DOCS / "mac-phone-demo-poster.png", W - 110 - 44 - 470, 190, f"Watch the demo · {round(sum(duration(p) for p in parts))} s")
    print(f"wrote {DOCS / 'mac-phone-demo.mp4'} and mac-phone-demo-poster.png")


if __name__ == "__main__":
    main()
