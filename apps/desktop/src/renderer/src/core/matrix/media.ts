// Media: authenticated downloads become blob: URLs (cached), uploads return mxc:// URIs.
import { mx, maybeMx } from "./client";
import { decryptAttachment, encryptAttachment, type EncryptedFile } from "./attachments";

const cache = new Map<string, Promise<string | null>>();

async function fetchMxc(mxc: string, thumb?: number): Promise<ArrayBuffer | null> {
  const client = maybeMx();
  if (!client) return null;
  const http = thumb
    ? client.mxcUrlToHttp(mxc, thumb, thumb, "crop", false, true, true)
    : client.mxcUrlToHttp(mxc, undefined, undefined, undefined, false, true, true);
  if (!http) return null;
  const res = await fetch(http, { headers: { Authorization: `Bearer ${client.getAccessToken() ?? ""}` } });
  if (!res.ok) return null;
  return res.arrayBuffer();
}

/** blob: URL for an mxc:// image (thumbnail when size is given). */
export function mediaUrl(mxc: string | null | undefined, size?: number): Promise<string | null> {
  if (!mxc || !mxc.startsWith("mxc://")) return Promise.resolve(mxc && /^(https?:|data:|blob:)/.test(mxc) ? mxc : null);
  const key = `${mxc}@${size ?? 0}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchMxc(mxc, size)
      .then((buf) => (buf ? URL.createObjectURL(new Blob([buf])) : null))
      .catch(() => null);
    cache.set(key, p);
  }
  return p;
}

export function encryptedMediaUrl(file: EncryptedFile, mimetype: string): Promise<string | null> {
  const key = `enc:${file.url}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchMxc(file.url)
      .then(async (buf) => (buf ? URL.createObjectURL(new Blob([await decryptAttachment(buf, file)], { type: mimetype })) : null))
      .catch(() => null);
    cache.set(key, p);
  }
  return p;
}

/** Downloads and decrypts a text resource (e.g. an app's HTML uploaded as encrypted media). */
export async function fetchEncryptedText(file: EncryptedFile): Promise<string> {
  const buf = await fetchMxc(file.url);
  if (!buf) throw new Error("Couldn't download the app");
  return new TextDecoder().decode(await decryptAttachment(buf, file));
}

export async function fetchMxcText(mxc: string): Promise<string> {
  const buf = await fetchMxc(mxc);
  if (!buf) throw new Error("Couldn't download the app");
  return new TextDecoder().decode(buf);
}

export async function uploadPlain(file: Blob, name: string): Promise<string> {
  const res = await mx().uploadContent(file, { name, type: file.type || "application/octet-stream", includeFilename: true });
  return res.content_uri;
}

export async function uploadEncrypted(file: Blob): Promise<EncryptedFile> {
  const { data, info } = await encryptAttachment(await file.arrayBuffer());
  const res = await mx().uploadContent(new Blob([data]), { type: "application/octet-stream", includeFilename: false });
  return { ...info, url: res.content_uri };
}

export async function imageSize(file: Blob): Promise<{ w: number; h: number } | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const bmp = await createImageBitmap(file);
    const size = { w: bmp.width, h: bmp.height };
    bmp.close();
    return size;
  } catch {
    return null;
  }
}
