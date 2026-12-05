import type { Screenshot } from "@w4/events";
import { AppWindow, ChevronLeft, ChevronRight, MessagesSquare, X } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/common/Button";
import { useMediaUrl } from "@/hooks/useMedia";

const KIND = { app: { label: "App", Icon: AppWindow }, conversation: { label: "Conversation", Icon: MessagesSquare } } as const;

function Shot({ shot, full = false }: { shot: Screenshot; full?: boolean }) {
  // Full size even for the card: thumbnails of a screenshot are unreadable.
  const src = useMediaUrl(shot.url);
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <span className={`flex items-center justify-center bg-lavender-card text-[12px] text-muted ${src || broken ? "" : "skeleton"} ${full ? "h-[60vh] w-[70vw]" : "h-full w-full"}`}>{broken ? "Picture unavailable" : ""}</span>;
  }
  return <img src={src} alt={shot.caption} onError={() => setBroken(true)} draggable={false} className={full ? "max-h-[78vh] max-w-[86vw] rounded-[10px] object-contain" : "h-full w-full object-cover object-top"} />;
}

function Lightbox({ shots, index, onIndex, onClose }: { shots: Screenshot[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const shot = shots[index]!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") onIndex((index + 1) % shots.length);
      else if (e.key === "ArrowLeft") onIndex((index - 1 + shots.length) % shots.length);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, shots.length, onIndex, onClose]);
  return (
    <div role="dialog" aria-label="Screenshot" data-lightbox className="no-drag fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-black/80" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <IconButton label="Close" onClick={onClose} className="absolute top-4 right-4 text-white hover:bg-white/10">
        <X size={20} />
      </IconButton>
      <div className="flex items-center gap-3">
        {shots.length > 1 && (
          <IconButton label="Previous" onClick={() => onIndex((index - 1 + shots.length) % shots.length)} className="text-white hover:bg-white/10">
            <ChevronLeft size={22} />
          </IconButton>
        )}
        <Shot shot={shot} full />
        {shots.length > 1 && (
          <IconButton label="Next" onClick={() => onIndex((index + 1) % shots.length)} className="text-white hover:bg-white/10">
            <ChevronRight size={22} />
          </IconButton>
        )}
      </div>
      {shot.caption && <p className="max-w-[70vw] text-center text-[14px] text-white/90">{shot.caption}</p>}
    </div>
  );
}

/** What the agent makes: conversations it has and apps it builds. */
export function Screenshots({ shots }: { shots: Screenshot[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!shots.length) return null;
  return (
    <>
      <div className="scroll-thin -mx-6 flex snap-x gap-3 overflow-x-auto px-6 pb-2" aria-label="Screenshots">
        {shots.map((s, i) => {
          const k = KIND[s.kind];
          return (
            <button
              key={`${s.url}-${i}`}
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`Open screenshot: ${s.caption || k.label}`}
              className="group w-[300px] shrink-0 snap-start overflow-hidden rounded-[10px] border border-lavender-line bg-surface text-left transition-colors hover:border-lavender-card-line"
            >
              <span className="block h-[196px] overflow-hidden border-b border-lavender-line bg-lavender-card">
                <Shot shot={s} />
              </span>
              <span className="flex items-start gap-1.5 px-2.5 py-2">
                <k.Icon size={13} className="mt-[3px] shrink-0 text-accent-icon" />
                <span className="line-clamp-2 text-[12px] leading-[17px] text-ink-2">{s.caption || k.label}</span>
              </span>
            </button>
          );
        })}
      </div>
      {open !== null && <Lightbox shots={shots} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}
