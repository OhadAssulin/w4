import { useEffect, useState } from "react";
import type { EncryptedFile } from "@/core/matrix/attachments";
import { encryptedMediaUrl, mediaUrl } from "@/core/matrix/media";

/** Resolves an mxc:// URL to a displayable blob: URL. */
export function useMediaUrl(mxc: string | null | undefined, size?: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (mxc) void mediaUrl(mxc, size).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [mxc, size]);
  return url;
}

export function useEncryptedMedia(file: EncryptedFile | null, mimetype: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const key = file?.url;
  useEffect(() => {
    let live = true;
    if (file) void encryptedMediaUrl(file, mimetype).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [key, mimetype]);
  return url;
}
