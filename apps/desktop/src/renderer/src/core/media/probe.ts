// What a picked file is, before it's sent: kind, size, a preview, and for
// videos a poster frame (sent as the message thumbnail).
import type { AttachmentKind } from "../types";

export interface ProbedMedia {
  kind: AttachmentKind;
  name: string;
  mimetype: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
  waveform?: number[];
  poster?: { blob: Blob; width: number; height: number };
  /** blob: URL to preview it in the composer (images, videos, posters). Revoke when done. */
  previewUrl?: string;
}

const POSTER_MAX = 720;

function kindFor(type: string): AttachmentKind {
  if (type.startsWith("image/") && type !== "image/svg+xml") return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "file";
}

async function probeImage(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const size = { width: bmp.width, height: bmp.height };
    bmp.close();
    return size;
  } catch {
    return null;
  }
}

/** Loads a media element from a blob and resolves once metadata is in (or null on error / timeout). */
function loadMedia<T extends HTMLMediaElement>(el: T, url: string, ready: keyof HTMLMediaElementEventMap = "loadedmetadata", ms = 8000): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    el.preload = "metadata";
    el.muted = true;
    el.addEventListener(ready, () => (clearTimeout(timer), resolve(el)), { once: true });
    el.addEventListener("error", () => (clearTimeout(timer), resolve(null)), { once: true });
    el.src = url;
  });
}

/**
 * Recordings (e.g. Chromium's WebM) often carry no duration: seeking far past
 * the end makes the browser work it out.
 */
async function measureDuration(el: HTMLMediaElement): Promise<number | undefined> {
  if (Number.isFinite(el.duration)) return el.duration * 1000;
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    el.addEventListener("durationchange", done, { once: true });
    setTimeout(done, 2500);
    el.currentTime = 1e9;
  });
  const ms = Number.isFinite(el.duration) ? el.duration * 1000 : undefined;
  el.currentTime = 0;
  return ms;
}

async function probeVideo(url: string): Promise<Pick<ProbedMedia, "width" | "height" | "duration" | "poster"> | null> {
  const video = await loadMedia(document.createElement("video"), url);
  if (!video || !video.videoWidth) return null;
  const duration = await measureDuration(video);
  // A frame a little way in is usually more telling than the first (often black) one.
  const seekTo = duration ? Math.min(1, (duration / 1000) * 0.1) : 0;
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    video.addEventListener("seeked", done, { once: true });
    setTimeout(done, 3000);
    video.currentTime = seekTo;
  });
  const scale = Math.min(1, POSTER_MAX / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  video.removeAttribute("src");
  video.load();
  return {
    width: video.videoWidth,
    height: video.videoHeight,
    duration,
    poster: blob ? { blob, width: canvas.width, height: canvas.height } : undefined,
  };
}

async function probeAudio(url: string): Promise<number | undefined> {
  const audio = await loadMedia(document.createElement("audio"), url);
  return audio ? measureDuration(audio) : undefined;
}

export async function probeFile(file: File): Promise<ProbedMedia> {
  const mimetype = file.type || "application/octet-stream";
  const base: ProbedMedia = { kind: kindFor(mimetype), name: file.name || "file", mimetype, size: file.size };
  if (base.kind === "image") {
    const size = await probeImage(file);
    // Formats Chromium can't decode (e.g. HEIC) go as files.
    if (!size) return { ...base, kind: "file" };
    return { ...base, ...size, previewUrl: URL.createObjectURL(file) };
  }
  if (base.kind === "video") {
    const url = URL.createObjectURL(file);
    const video = await probeVideo(url);
    URL.revokeObjectURL(url);
    if (!video) return { ...base, kind: "file" };
    return { ...base, ...video, previewUrl: video.poster ? URL.createObjectURL(video.poster.blob) : undefined };
  }
  if (base.kind === "audio") {
    const url = URL.createObjectURL(file);
    const duration = await probeAudio(url);
    URL.revokeObjectURL(url);
    return { ...base, duration };
  }
  return base;
}
