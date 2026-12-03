// Any other file: an icon for its type, name, size, and save (downloaded and
// decrypted only when asked).
import { Download, File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, Presentation, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Spinner } from "@/components/common/Button";
import { formatBytes } from "@/core/media/waveform";
import type { Attachment } from "@/core/types";
import { useUi } from "@/stores/ui";
import { saveAttachment } from "./media-src";

const ext = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "").toUpperCase();

export function fileIcon(mimetype: string, name: string): LucideIcon {
  const e = ext(name).toLowerCase();
  if (mimetype.startsWith("image/")) return FileImage;
  if (mimetype.startsWith("video/")) return FileVideo;
  if (mimetype.startsWith("audio/")) return FileAudio;
  if (/zip|rar|7z|tar|gz|bz2/.test(e) || /zip|compressed|archive/.test(mimetype)) return FileArchive;
  if (/xls|xlsx|csv|numbers|ods/.test(e) || /spreadsheet|csv/.test(mimetype)) return FileSpreadsheet;
  if (/ppt|pptx|key|odp/.test(e) || /presentation/.test(mimetype)) return Presentation;
  if (/js|ts|tsx|py|go|rs|java|json|html|css|sh|yml|yaml|sql/.test(e)) return FileCode;
  if (/pdf|doc|docx|txt|md|rtf|pages|odt/.test(e) || /pdf|text|word/.test(mimetype)) return FileText;
  return File;
}

export function FileAttachment({ a }: { a: Attachment }) {
  const [saving, setSaving] = useState(false);
  const Icon = fileIcon(a.mimetype, a.name);
  const save = async () => {
    setSaving(true);
    const ok = await saveAttachment(a, a.name);
    setSaving(false);
    if (!ok) useUi.getState().toast(`Couldn't download ${a.name}`, "error");
  };
  const meta = [formatBytes(a.size), ext(a.name)].filter(Boolean).join(" · ");
  return (
    <div className="flex w-[300px] max-w-full items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-lavender-tile text-accent-icon">
        <Icon size={21} strokeWidth={1.7} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-ink" title={a.name}>
          {a.name}
        </span>
        <span className="block text-[12px] text-muted">{meta || a.mimetype}</span>
      </span>
      <button
        type="button"
        aria-label={`Download ${a.name}`}
        title="Download"
        disabled={saving}
        onClick={() => void save()}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-ink"
      >
        {saving ? <Spinner size={15} /> : <Download size={17} />}
      </button>
    </div>
  );
}
