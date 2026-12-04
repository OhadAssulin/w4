import { MAX_SCREENSHOTS, type Screenshot } from "@w4/events";
import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button, IconButton } from "@/components/common/Button";
import { uploadPlain } from "@/core/matrix/media";
import { useMediaUrl } from "@/hooks/useMedia";
import { useUi } from "@/stores/ui";
import { FieldLabel } from "../DeveloperFields";

const MAX_BYTES = 8 * 1024 * 1024;

function Thumb({ shot, onChange, onRemove }: { shot: Screenshot; onChange: (s: Screenshot) => void; onRemove: () => void }) {
  const src = useMediaUrl(shot.url, 320);
  return (
    <div className="flex gap-3 rounded-[10px] border border-line p-2.5">
      <span className="h-[72px] w-[112px] shrink-0 overflow-hidden rounded-[7px] border border-line-soft bg-lavender-card">
        {src ? <img src={src} alt="" className="h-full w-full object-cover object-top" /> : <span className="skeleton block h-full w-full" />}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <input
          value={shot.caption}
          maxLength={120}
          onChange={(e) => onChange({ ...shot, caption: e.target.value })}
          placeholder="What it shows, e.g. “A shortlist app people vote on”"
          aria-label="Caption"
          className="h-9 w-full rounded-[8px] border border-line bg-surface px-2.5 text-[14px] text-ink outline-none focus:border-lavender-card-line"
        />
        <select
          value={shot.kind}
          onChange={(e) => onChange({ ...shot, kind: e.target.value as Screenshot["kind"] })}
          aria-label="Kind"
          className="h-8 rounded-[7px] border border-line bg-surface px-2 text-[13px] text-ink outline-none"
        >
          <option value="conversation">A conversation</option>
          <option value="app">An app it builds</option>
        </select>
      </div>
      <IconButton label="Remove screenshot" onClick={onRemove}>
        <Trash2 size={16} />
      </IconButton>
    </div>
  );
}

/** Pictures of conversations your agent has and apps it builds, for its store page. */
export function ScreenshotsEditor({ value, onChange }: { value: Screenshot[]; onChange: (v: Screenshot[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const room = MAX_SCREENSHOTS - value.length;
      const next = [...value];
      for (const file of [...files].slice(0, room)) {
        if (!file.type.startsWith("image/")) continue;
        if (file.size > MAX_BYTES) {
          useUi.getState().toast(`${file.name} is over 8 MB.`, "error");
          continue;
        }
        next.push({ url: await uploadPlain(file, file.name), caption: "", kind: "app" });
      }
      onChange(next);
    } catch {
      useUi.getState().toast("Couldn't upload that picture. Try again.", "error");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div>
      <FieldLabel hint={`${value.length}/${MAX_SCREENSHOTS} · shown on your store page`}>Screenshots</FieldLabel>
      <div className="space-y-2">
        {value.map((s, i) => (
          <Thumb key={`${s.url}-${i}`} shot={s} onChange={(next) => onChange(value.map((x, j) => (j === i ? next : x)))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
        ))}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => void add(e.target.files)} />
      {value.length < MAX_SCREENSHOTS && (
        <Button type="button" size="sm" variant="secondary" className="mt-2" icon={<ImagePlus size={14} />} loading={busy} onClick={() => input.current?.click()}>
          Add screenshots
        </Button>
      )}
      <p className="mt-1.5 text-[12px] text-faint">Show a real conversation and an app it made. Pictures are public, so leave out anything private.</p>
    </div>
  );
}
