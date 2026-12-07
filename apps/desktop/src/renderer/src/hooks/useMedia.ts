import { useEffect, useState } from "react";
import { loadedMediaUrl, mediaUrl } from "@/core/matrix/media";

/** Resolves an mxc:// URL to a displayable blob: URL (at once when it's loaded already: no placeholder flash). */
export function useMediaUrl(mxc: string | null | undefined, size?: number): string | null {
  const [url, setUrl] = useState<string | null>(() => loadedMediaUrl(mxc, size) ?? null);
  useEffect(() => {
    const known = loadedMediaUrl(mxc, size);
    if (known !== undefined) {
      setUrl(known);
      return;
    }
    let live = true;
    setUrl(null);
    if (mxc) void mediaUrl(mxc, size).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [mxc, size]);
  return url;
}
