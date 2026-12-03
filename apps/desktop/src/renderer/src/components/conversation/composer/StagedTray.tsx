// The tray above the text field: what you're about to send, with previews,
// upload progress, and a way to take things out.
import { AlertCircle, Mic, Play, X } from "lucide-react";
import { formatBytes, formatDuration } from "@/core/media/waveform";
import { fileIcon } from "../attachments/FileAttachment";
import type { StagedItem } from "./useStagedMedia";

function Progress({ value }: { value: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-black/35" aria-label={`Uploading ${Math.round(value * 100)}%`}>
      <svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
        <circle cx="19" cy="19" r={r} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="3" />
        <circle cx="19" cy="19" r={r} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} transform="rotate(-90 19 19)" className="transition-[stroke-dashoffset] duration-200" />
      </svg>
    </span>
  );
}

function Thumb({ it }: { it: StagedItem }) {
  const m = it.media;
  if (!m) return <span className="skeleton block h-full w-full" />;
  if ((m.kind === "image" || m.kind === "video") && m.previewUrl) {
    return (
      <>
        <img src={m.previewUrl} alt="" draggable={false} className="h-full w-full object-cover" />
        {m.kind === "video" && m.duration ? (
          <span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 py-px text-[10px] font-medium text-white tabular-nums">
            <Play size={8} fill="currentColor" />
            {formatDuration(m.duration)}
          </span>
        ) : null}
      </>
    );
  }
  const Icon = m.kind === "voice" ? Mic : fileIcon(m.mimetype, m.name);
  return (
    <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-lavender-tile px-1.5 text-accent-icon">
      <Icon size={22} strokeWidth={1.7} />
      <span className="w-full truncate text-center text-[10px] text-ink-2">{m.name}</span>
      <span className="text-[9px] text-muted">{m.kind === "audio" ? formatDuration(m.duration) : formatBytes(m.size)}</span>
    </span>
  );
}

export function StagedTray({ items, onRemove, busy }: { items: StagedItem[]; onRemove: (id: string) => void; busy: boolean }) {
  if (!items.length) return null;
  const failed = items.find((i) => i.error);
  return (
    <div className="border-b border-line-soft px-3 pt-3 pb-2.5">
      <ul className="scroll-thin flex gap-2.5 overflow-x-auto pb-1" aria-label="Ready to send">
        {items.map((it) => (
          <li key={it.id} className="animate-pop relative shrink-0">
            <div className={`relative h-[76px] w-[76px] overflow-hidden rounded-[12px] border ${it.error ? "border-danger/60" : "border-line-soft"}`} title={it.error ?? it.file.name}>
              <Thumb it={it} />
              {it.progress !== null && <Progress value={it.progress} />}
              {it.error && (
                <span className="absolute inset-0 flex items-center justify-center bg-danger/20 text-danger">
                  <AlertCircle size={22} />
                </span>
              )}
            </div>
            {!busy && (
              <button
                type="button"
                aria-label={`Remove ${it.file.name}`}
                onClick={() => onRemove(it.id)}
                className="absolute -top-1.5 -right-1.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-surface bg-ink text-surface shadow-sm hover:bg-ink-2"
              >
                <X size={12} strokeWidth={2.6} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className={`mt-1 text-[12px] ${failed ? "text-danger" : "text-faint"}`}>
        {failed ? `${failed.error?.replace(/\.$/, "")}. Send again or remove it.` : busy ? "Encrypting and sending…" : `${items.length} ${items.length === 1 ? "item" : "items"} · add a caption, then send`}
      </p>
    </div>
  );
}
