// Attachments as blob: URLs: decrypted (encrypted rooms) or fetched with the
// session's token (plain mxc://). Small media loads eagerly; videos and files
// load when someone asks for them.
import { bridge } from "@/core/config";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EncryptedFile } from "@/core/matrix/attachments";
import { encryptedMediaUrl, mediaUrl } from "@/core/matrix/media";
import type { MediaRef } from "@/core/types";

export function resolveMedia(ref: MediaRef): Promise<string | null> {
  if (ref.file) return encryptedMediaUrl(ref.file as unknown as EncryptedFile, ref.mimetype);
  return mediaUrl(ref.url);
}

export function useMediaSrc(ref: MediaRef | null, eager: boolean) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = ref ? (ref.url ?? (ref.file?.url as string | undefined) ?? "") : "";
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<string | null> => {
    if (!ref) return null;
    setLoading(true);
    setFailed(false);
    const url = await resolveMedia(ref).catch(() => null);
    if (live.current) {
      setSrc(url);
      setFailed(!url);
      setLoading(false);
    }
    return url;
    // Keyed by the media URL (resolving is cached): the ref object itself is new on every render.
  }, [key]);

  useEffect(() => {
    setSrc(null);
    if (eager && ref) void load();
  }, [key, eager]);

  return { src, load, loading, failed };
}

/** Saves an attachment to disk (the browser's / Electron's download flow; a phone's share sheet). */
export async function saveAttachment(ref: MediaRef, name: string): Promise<boolean> {
  const url = await resolveMedia(ref).catch(() => null);
  if (!url) return false;
  if (bridge.saveFile) {
    const data = await fetch(url).then((r) => r.blob()).catch(() => null);
    return data ? bridge.saveFile({ name, data }).then(() => true, () => false) : false;
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}
