// Files waiting to be sent: picked, pasted or dropped, previewed in the
// composer, then sent one after another with upload progress. The caption goes
// on the first one.
import { useCallback, useEffect, useRef, useState } from "react";
import { probeFile, type ProbedMedia } from "@/core/media/probe";
import { sendMedia } from "@/core/matrix/send-media";

export interface StagedItem {
  id: string;
  file: File;
  /** Null while it's still being looked at. */
  media: ProbedMedia | null;
  /** 0–1 while uploading. */
  progress: number | null;
  error: string | null;
}

const MAX_STAGED = 20;
let seq = 0;

export function useStagedMedia(roomId: string) {
  const [items, setItems] = useState<StagedItem[]>([]);
  const [sending, setSending] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const patch = (id: string, p: Partial<StagedItem>) => setItems((list) => list.map((it) => (it.id === id ? { ...it, ...p } : it)));
  const revoke = (it: StagedItem) => it.media?.previewUrl && URL.revokeObjectURL(it.media.previewUrl);

  const clear = useCallback(() => {
    itemsRef.current.forEach(revoke);
    setItems([]);
  }, []);
  // A different conversation starts with an empty tray.
  useEffect(() => clear, [roomId, clear]);

  const add = useCallback((files: FileList | File[]) => {
    const picked = Array.from(files).slice(0, Math.max(0, MAX_STAGED - itemsRef.current.length));
    const fresh = picked.map((file) => ({ id: `staged-${++seq}`, file, media: null, progress: null, error: null }));
    setItems((list) => [...list, ...fresh]);
    for (const it of fresh) void probeFile(it.file).then((media) => patch(it.id, { media }));
  }, []);

  const remove = useCallback((id: string) => {
    const it = itemsRef.current.find((x) => x.id === id);
    if (it) revoke(it);
    setItems((list) => list.filter((x) => x.id !== id));
  }, []);

  /** Sends everything staged; whatever fails stays in the tray with its error. */
  const sendAll = useCallback(
    async (caption: string, replyTo?: string) => {
      setSending(true);
      let first = true;
      for (const it of itemsRef.current) {
        const media = it.media ?? (await probeFile(it.file));
        patch(it.id, { progress: 0, error: null, media });
        try {
          await sendMedia(roomId, it.file, media, {
            caption: first ? caption : undefined,
            replyTo: first ? replyTo : undefined,
            onProgress: (p) => patch(it.id, { progress: p }),
          });
          revoke({ ...it, media });
          setItems((list) => list.filter((x) => x.id !== it.id));
          first = false;
        } catch (err) {
          patch(it.id, { progress: null, error: err instanceof Error && err.name === "TooLargeError" ? err.message : `Couldn't send ${it.file.name}` });
        }
      }
      setSending(false);
    },
    [roomId],
  );

  return { items, add, remove, clear, sendAll, sending };
}
