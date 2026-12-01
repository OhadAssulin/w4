import { Download, FileText } from "lucide-react";
import type { EncryptedFile } from "@/core/matrix/attachments";
import type { Attachment as AttachmentData } from "@/core/types";
import { useEncryptedMedia, useMediaUrl } from "@/hooks/useMedia";

function formatSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AttachmentView({ a }: { a: AttachmentData }) {
  const enc = useEncryptedMedia((a.file as unknown as EncryptedFile) ?? null, a.mimetype);
  const plain = useMediaUrl(a.file ? null : a.url);
  const src = enc ?? plain;
  if (a.kind === "image") {
    const ratio = a.width && a.height ? a.height / a.width : 0.66;
    const w = Math.min(320, a.width ?? 320);
    return src ? (
      <img src={src} alt={a.name} className="block max-w-full rounded-[8px]" style={{ width: w }} draggable={false} />
    ) : (
      <div className="skeleton rounded-[8px]" style={{ width: w, height: Math.round(w * ratio) }} />
    );
  }
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-lavender-tile text-accent-icon">
        <FileText size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-ink">{a.name}</span>
        <span className="block text-[12px] text-muted">{formatSize(a.size) || a.mimetype}</span>
      </span>
      {src && (
        <a href={src} download={a.name} aria-label={`Download ${a.name}`} className="rounded-[7px] p-2 text-muted hover:bg-black/[0.05] hover:text-ink">
          <Download size={17} />
        </a>
      )}
    </div>
  );
}
