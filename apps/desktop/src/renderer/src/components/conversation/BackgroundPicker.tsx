// The conversation's background (from its name in the header): none, a colour,
// a gradient, a pattern, or a picture of your own. Yours only, on all your devices.
import { Ban, ImagePlus, Loader2 } from "lucide-react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BACKGROUNDS, setRoomBackground, useBackgrounds } from "@/core/backgrounds";
import { uploadPlain } from "@/core/matrix/media";
import { useUi } from "@/stores/ui";

const MAX_BYTES = 15 * 1024 * 1024;

function Swatch({ label, on, style, onPick, children }: { label: string; on: boolean; style?: CSSProperties; onPick: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onPick}
      className={`flex h-7 w-7 items-center justify-center rounded-full border text-muted transition-transform hover:scale-110 ${
        on ? "border-accent shadow-[0_0_0_2px_var(--w4-surface),0_0_0_4px_var(--w4-accent)]" : "border-line"
      }`}
      style={style}
    >
      {children}
    </button>
  );
}

export function BackgroundPicker({ roomId }: { roomId: string }) {
  const current = useBackgrounds((s) => s.byRoom[roomId]);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useUi.getState().toast;
  const pick = (value: string | null) => void setRoomBackground(roomId, value).catch(() => toast("Couldn't save the background. Try again.", "error"));
  const upload = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Choose an image file.", "error");
    if (file.size > MAX_BYTES) return toast("That image is over 15 MB.", "error");
    setBusy(true);
    try {
      await setRoomBackground(roomId, await uploadPlain(file, file.name));
    } catch {
      toast("Couldn't use that picture. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="px-2 pb-1">
      <p className="pb-2 text-[12px] font-medium text-muted">Background · only you see it</p>
      <div role="radiogroup" aria-label="Background" className="grid grid-cols-8 gap-1.5">
        <Swatch label="No background" on={!current} onPick={() => pick(null)} style={{ background: "var(--w4-bg)" }}>
          <Ban size={13} />
        </Swatch>
        {BACKGROUNDS.map((b) => (
          <Swatch key={b.id} label={b.label} on={current === b.id} onPick={() => pick(b.id)} style={{ background: b.swatch }} />
        ))}
        <Swatch label="Your own picture" on={Boolean(current?.startsWith("mxc://"))} onPick={() => input.current?.click()}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
        </Swatch>
      </div>
      <input ref={input} type="file" accept="image/*" hidden aria-label="Background picture" onChange={(e) => void upload(e.target.files?.[0])} />
    </div>
  );
}
