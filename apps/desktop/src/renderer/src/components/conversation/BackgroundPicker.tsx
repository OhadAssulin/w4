// The conversation's background (from its name in the header): none, a colour,
// a gradient, a pattern, or a picture. "Just me" is yours, on all your devices;
// "Everyone" is the conversation's, for whoever may change how it looks. Yours wins.
import { NO_BACKGROUND, W4 } from "@w4/events";
import { Ban, ImagePlus, Loader2, Users } from "lucide-react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usableImage } from "@/components/common/PickImageButton";
import { BACKGROUNDS, presetById, setRoomBackground, setSharedBackground, useBackgrounds } from "@/core/backgrounds";
import { uploadPlain } from "@/core/matrix/media";
import { canSetState } from "@/core/matrix/rooms-admin";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

type Scope = "mine" | "everyone";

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

function ScopeSwitch({ scope, onChange }: { scope: Scope; onChange: (s: Scope) => void }) {
  const tab = (id: Scope, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={scope === id}
      onClick={() => onChange(id)}
      className={`whitespace-nowrap rounded-[6px] px-2 py-0.5 text-[12px] ${scope === id ? "bg-lavender-card font-medium text-accent-strong" : "text-muted hover:text-ink-2"}`}
    >
      {label}
    </button>
  );
  return (
    <div role="tablist" aria-label="Who sees the background" className="flex gap-0.5">
      {tab("mine", "Just me")}
      {tab("everyone", "Everyone")}
    </div>
  );
}

export function BackgroundPicker({ roomId }: { roomId: string }) {
  const mine = useBackgrounds((s) => s.byRoom[roomId]);
  const shared = useRooms((s) => s.rooms[roomId]?.meta?.background);
  const sharedBy = useRooms((s) => s.rooms[roomId]?.backgroundBy);
  const canShare = canSetState(roomId, W4.ROOM);
  const [scope, setScope] = useState<Scope>("mine");
  const everyone = scope === "everyone" && canShare;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useUi.getState().toast;
  const save = (value: string | null) => (everyone ? setSharedBackground(roomId, value) : setRoomBackground(roomId, value));
  const pick = (value: string | null) => void save(value).catch(() => toast("Couldn't save the background. Try again.", "error"));
  const upload = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file || !usableImage(file)) return;
    setBusy(true);
    try {
      await save(await uploadPlain(file, file.name));
    } catch {
      toast("Couldn't use that picture. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  // What's picked in this scope: yours ("none" when you turned the conversation's off), or the conversation's.
  const current = everyone ? shared : mine;
  const followsRoom = !everyone && Boolean(shared) && !mine;
  const sharedSwatch = shared?.startsWith("mxc://") ? undefined : { background: presetById(shared)?.swatch };
  return (
    <div className="px-2 pb-1">
      <div className="flex items-center justify-between gap-2 pb-2">
        <p className="whitespace-nowrap text-[12px] font-medium text-muted">{canShare ? "Background" : "Background · only you see it"}</p>
        {canShare && <ScopeSwitch scope={scope} onChange={setScope} />}
      </div>
      <div role="radiogroup" aria-label="Background" className="grid grid-cols-8 gap-1.5">
        <Swatch
          label="No background"
          on={everyone ? !shared : mine === NO_BACKGROUND || (!mine && !shared)}
          onPick={() => pick(everyone || !shared ? null : NO_BACKGROUND)}
          style={{ background: "var(--w4-bg)" }}
        >
          <Ban size={13} />
        </Swatch>
        {!everyone && shared && (
          <Swatch label="The conversation's background" on={followsRoom} onPick={() => pick(null)} style={sharedSwatch}>
            <Users size={13} />
          </Swatch>
        )}
        {BACKGROUNDS.map((b) => (
          <Swatch key={b.id} label={b.label} on={current === b.id} onPick={() => pick(b.id)} style={{ background: b.swatch }} />
        ))}
        <Swatch label={everyone ? "A picture for everyone" : "Your own picture"} on={Boolean(current?.startsWith("mxc://"))} onPick={() => input.current?.click()}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
        </Swatch>
      </div>
      {(canShare || (shared && sharedBy)) && (
        <p className="pt-2 text-[11.5px] leading-[16px] text-muted">
          {canShare && (everyone ? "Everyone here sees it, unless they pick their own. " : "Only you see it. ")}
          {shared && sharedBy ? `${sharedBy} set this conversation's background for everyone.` : ""}
        </p>
      )}
      <input ref={input} type="file" accept="image/*" hidden aria-label="Background picture" onChange={(e) => void upload(e.target.files?.[0])} />
    </div>
  );
}
