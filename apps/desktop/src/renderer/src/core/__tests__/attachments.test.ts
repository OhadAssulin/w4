import { describe, expect, it } from "vitest";
import { attachmentOf, buildMediaContent } from "../matrix/attachment-content";
import { bucketLevels, formatBytes, formatDuration, fromMatrixWaveform, resample, toMatrixWaveform } from "../media/waveform";

const enc = { url: "mxc://w4.local/abc", key: { k: "x" }, iv: "iv", hashes: { sha256: "h" }, v: "v2" };

describe("media messages", () => {
  it("round-trips a captioned photo in an encrypted room", () => {
    const content = buildMediaContent({
      kind: "image",
      name: "IMG_0042.jpg",
      mimetype: "image/jpeg",
      size: 123456,
      upload: { file: enc },
      width: 1600,
      height: 1200,
      caption: "  Sunset from the roof ",
    });
    expect(content).toMatchObject({ msgtype: "m.image", body: "Sunset from the roof", filename: "IMG_0042.jpg", file: enc, info: { w: 1600, h: 1200, size: 123456 } });
    expect(attachmentOf(content)).toMatchObject({ kind: "image", name: "IMG_0042.jpg", caption: "Sunset from the roof", file: enc, url: null, width: 1600 });
  });

  it("sends videos with a poster frame and a duration", () => {
    const content = buildMediaContent({
      kind: "video",
      name: "clip.mp4",
      mimetype: "video/mp4",
      size: 9_000_000,
      upload: { url: "mxc://w4.local/video" },
      width: 1920,
      height: 1080,
      duration: 12_345.6,
      thumbnail: { upload: { url: "mxc://w4.local/poster" }, mimetype: "image/jpeg", size: 40_000, width: 640, height: 360 },
    });
    expect(content).toMatchObject({ msgtype: "m.video", body: "clip.mp4", url: "mxc://w4.local/video", info: { duration: 12346, thumbnail_url: "mxc://w4.local/poster", thumbnail_info: { w: 640, h: 360 } } });
    const a = attachmentOf(content);
    expect(a).toMatchObject({ kind: "video", caption: null, duration: 12346, thumbnail: { url: "mxc://w4.local/poster", width: 640, height: 360 } });
  });

  it("sends voice messages the way Element does", () => {
    const content = buildMediaContent({
      kind: "voice",
      name: "voice-message.webm",
      mimetype: "audio/webm",
      size: 20_000,
      upload: { file: enc },
      duration: 7_200,
      waveform: [0, 0.5, 1],
      replyTo: "$parent",
    });
    expect(content).toMatchObject({
      msgtype: "m.audio",
      body: "Voice message",
      "org.matrix.msc3245.voice": {},
      "org.matrix.msc1767.audio": { duration: 7200, waveform: [0, 512, 1024] },
      "m.relates_to": { "m.in_reply_to": { event_id: "$parent" } },
    });
    const a = attachmentOf(content);
    expect(a?.kind).toBe("voice");
    expect(a?.caption).toBeNull();
    expect(a?.duration).toBe(7200);
    expect(a?.waveform).toEqual([0, 0.5, 1]);
  });

  it("reads other clients' events: plain audio, files, media sent as m.file", () => {
    expect(attachmentOf({ msgtype: "m.audio", body: "song.mp3", url: "mxc://x/y", info: { mimetype: "audio/mpeg", duration: 3000 } })).toMatchObject({ kind: "audio", name: "song.mp3", duration: 3000 });
    expect(attachmentOf({ msgtype: "m.file", body: "Lease.pdf", url: "mxc://x/y", info: { mimetype: "application/pdf", size: 10 } })).toMatchObject({ kind: "file", name: "Lease.pdf", caption: null });
    expect(attachmentOf({ msgtype: "m.file", body: "movie.mov", url: "mxc://x/y", info: { mimetype: "video/quicktime" } })?.kind).toBe("video");
    expect(attachmentOf({ msgtype: "m.text", body: "hi" })).toBeNull();
  });
});

describe("waveforms and labels", () => {
  it("buckets samples into normalized bars", () => {
    expect(bucketLevels([0.1, 0.2, 0.4, 0.2], 2)).toEqual([0.5, 1]);
    expect(bucketLevels([], 3)).toEqual([0, 0, 0]);
    expect(resample([0, 1], 4)).toEqual([0, 0, 1, 1]);
  });
  it("converts to and from the 0–1024 wire format", () => {
    expect(toMatrixWaveform([0, 0.25, 2])).toEqual([0, 256, 1024]);
    expect(fromMatrixWaveform([0, 256, 1024])).toEqual([0, 0.25, 1]);
    expect(fromMatrixWaveform("nope")).toBeNull();
  });
  it("formats durations and sizes", () => {
    expect(formatDuration(7_400)).toBe("0:07");
    expect(formatDuration(754_000)).toBe("12:34");
    expect(formatDuration(3_723_000)).toBe("1:02:03");
    expect(formatDuration(null)).toBe("0:00");
    expect(formatBytes(2_500_000)).toBe("2.4 MB");
  });
});
