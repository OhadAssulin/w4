// Sends photos, videos, audio, voice messages and files: uploads (encrypted
// in encrypted rooms), then posts the media message.
import type { ProbedMedia } from "../media/probe";
import { buildMediaContent, type OutgoingMediaContent } from "./attachment-content";
import { mx } from "./client";
import { maxUploadSize, uploadEncrypted, uploadPlain, type OnProgress } from "./media";
import { formatBytes } from "../media/waveform";

export class TooLargeError extends Error {
  constructor(name: string, limit: number) {
    super(`${name} is too big to send (the limit is ${formatBytes(limit)}).`);
    this.name = "TooLargeError";
  }
}

export interface SendMediaOptions {
  caption?: string;
  replyTo?: string;
  onProgress?: OnProgress;
}

async function upload(roomId: string, blob: Blob, name: string, onProgress?: OnProgress): Promise<OutgoingMediaContent["upload"]> {
  const encrypted = mx().getRoom(roomId)?.hasEncryptionStateEvent() ?? true;
  return encrypted ? { file: { ...(await uploadEncrypted(blob, onProgress)) } } : { url: await uploadPlain(blob, name, onProgress) };
}

export async function sendMedia(roomId: string, blob: Blob, media: ProbedMedia, opts: SendMediaOptions = {}): Promise<void> {
  const limit = await maxUploadSize();
  if (limit && blob.size > limit) throw new TooLargeError(media.name, limit);
  // The poster is small: upload it first, then the file with real progress.
  const thumbnail = media.poster
    ? {
        upload: await upload(roomId, media.poster.blob, "poster.jpg"),
        mimetype: "image/jpeg",
        size: media.poster.blob.size,
        width: media.poster.width,
        height: media.poster.height,
      }
    : undefined;
  const content = buildMediaContent({
    kind: media.kind,
    name: media.name,
    mimetype: media.mimetype,
    size: blob.size,
    upload: await upload(roomId, blob, media.name, opts.onProgress),
    width: media.width,
    height: media.height,
    duration: media.duration,
    waveform: media.waveform,
    thumbnail,
    caption: opts.caption,
    replyTo: opts.replyTo,
  });
  // The SDK's typed event map doesn't know the voice-message extension keys.
  await (mx().sendEvent as unknown as (r: string, t: string, c: Record<string, unknown>) => Promise<unknown>)(roomId, "m.room.message", content);
}
