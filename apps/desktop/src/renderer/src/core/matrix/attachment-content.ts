// Media messages on the wire, both ways: what we read out of m.image /
// m.video / m.audio / m.file events, and what we send. Pure (unit tested).
//
// Voice messages follow Element's MSC3245 (m.audio + "org.matrix.msc3245.voice"
// + MSC1767 "org.matrix.msc1767.audio" { duration, waveform }); captions follow
// MSC2530 (a body that differs from `filename`).
import type { Attachment, AttachmentKind, MediaRef } from "../types";
import { fromMatrixWaveform, toMatrixWaveform } from "../media/waveform";

type Content = Record<string, unknown>;

const MSGTYPES = new Set(["m.image", "m.video", "m.audio", "m.file"]);
export const VOICE_KEY = "org.matrix.msc3245.voice";
export const AUDIO_KEY = "org.matrix.msc1767.audio";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const ref = (url: unknown, file: unknown, mimetype: unknown): MediaRef | null =>
  typeof url === "string" || (file && typeof file === "object")
    ? { url: typeof url === "string" ? url : null, file: (file as Record<string, unknown>) ?? null, mimetype: String(mimetype ?? "application/octet-stream") }
    : null;

function kindOf(content: Content, mimetype: string): AttachmentKind {
  switch (content.msgtype) {
    case "m.image":
      return "image";
    case "m.video":
      return "video";
    case "m.audio":
      return content[VOICE_KEY] !== undefined ? "voice" : "audio";
    default:
      // Some clients send playable media as m.file.
      return /^video\//.test(mimetype) ? "video" : /^audio\//.test(mimetype) ? "audio" : "file";
  }
}

export function attachmentOf(content: Content): Attachment | null {
  if (!MSGTYPES.has(String(content.msgtype))) return null;
  const info = (content.info ?? {}) as Content;
  const extensible = (content[AUDIO_KEY] ?? {}) as Content;
  const mimetype = String(info.mimetype ?? "application/octet-stream");
  const media = ref(content.url, content.file, mimetype) ?? { url: null, file: null, mimetype };
  const body = typeof content.body === "string" ? content.body : "";
  const filename = typeof content.filename === "string" && content.filename ? content.filename : null;
  const thumbInfo = (info.thumbnail_info ?? {}) as Content;
  const thumb = ref(info.thumbnail_url, info.thumbnail_file, thumbInfo.mimetype ?? "image/jpeg");
  const kind = kindOf(content, mimetype);
  return {
    ...media,
    kind,
    name: filename ?? (body || "file"),
    // Voice messages' body is just "Voice message", never a caption.
    caption: kind !== "voice" && filename && body && body !== filename ? body : null,
    size: num(info.size),
    width: num(info.w),
    height: num(info.h),
    duration: num(info.duration) ?? num(extensible.duration),
    waveform: kind === "voice" || kind === "audio" ? fromMatrixWaveform(extensible.waveform) : null,
    thumbnail: thumb ? { ...thumb, width: num(thumbInfo.w), height: num(thumbInfo.h) } : null,
  };
}

/** What a media message needs, once the blobs are uploaded. */
export interface OutgoingMediaContent {
  kind: AttachmentKind;
  name: string;
  mimetype: string;
  size: number;
  /** The uploaded file: plain mxc:// URL or EncryptedFile. */
  upload: { url: string } | { file: Record<string, unknown> };
  width?: number;
  height?: number;
  duration?: number;
  waveform?: number[];
  thumbnail?: { upload: { url: string } | { file: Record<string, unknown> }; mimetype: string; size: number; width: number; height: number };
  caption?: string;
  replyTo?: string;
}

const MSGTYPE_OF: Record<AttachmentKind, string> = { image: "m.image", video: "m.video", audio: "m.audio", voice: "m.audio", file: "m.file" };

export function buildMediaContent(m: OutgoingMediaContent): Content {
  const info: Content = { mimetype: m.mimetype, size: m.size };
  if (m.width && m.height) Object.assign(info, { w: m.width, h: m.height });
  if (m.duration) info.duration = Math.round(m.duration);
  if (m.thumbnail) {
    const t = m.thumbnail;
    if ("url" in t.upload) info.thumbnail_url = t.upload.url;
    else info.thumbnail_file = t.upload.file;
    info.thumbnail_info = { mimetype: t.mimetype, size: t.size, w: t.width, h: t.height };
  }
  const caption = m.caption?.trim();
  const content: Content = {
    msgtype: MSGTYPE_OF[m.kind],
    body: caption || (m.kind === "voice" ? "Voice message" : m.name),
    filename: m.name,
    info,
    ...("url" in m.upload ? { url: m.upload.url } : { file: m.upload.file }),
  };
  if (m.kind === "voice" || m.kind === "audio") {
    content[AUDIO_KEY] = { duration: Math.round(m.duration ?? 0), ...(m.waveform?.length ? { waveform: toMatrixWaveform(m.waveform) } : {}) };
  }
  if (m.kind === "voice") content[VOICE_KEY] = {};
  if (m.replyTo) content["m.relates_to"] = { "m.in_reply_to": { event_id: m.replyTo } };
  return content;
}
