// Full-window viewer for a photo or video: dark stage, Esc or click outside to
// close, save to disk.
import { Download, X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { formatBytes } from "@/core/media/waveform";
import type { Attachment } from "@/core/types";
import { useUi } from "@/stores/ui";
import { saveAttachment } from "./media-src";

interface Props {
  a: Attachment;
  src: string;
  sender?: string;
  onClose: () => void;
}

export function MediaViewer({ a, src, sender, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const save = async () => {
    if (!(await saveAttachment(a, a.name))) useUi.getState().toast(`Couldn't save ${a.name}`, "error");
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={a.name}
      className="animate-pop fixed inset-0 z-[60] flex flex-col bg-[#0b0e13]/95 text-white"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <header className="drag flex h-[60px] shrink-0 items-center gap-3 pr-4 pl-[96px]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{a.caption ?? a.name}</p>
          <p className="truncate text-[12px] text-white/55">{[sender, formatBytes(a.size)].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" aria-label={`Save ${a.name}`} title="Save" onClick={() => void save()} className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white">
          <Download size={18} />
        </button>
        <button type="button" aria-label="Close" title="Close" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white">
          <X size={20} />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 items-center justify-center px-8 pb-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        {a.kind === "video" ? (
          <video src={src} controls autoPlay playsInline className="max-h-full max-w-full rounded-[10px] bg-black shadow-2xl" />
        ) : (
          <img src={src} alt={a.caption ?? a.name} draggable={false} className="max-h-full max-w-full rounded-[6px] object-contain shadow-2xl" />
        )}
      </div>
    </div>,
    document.body,
  );
}
