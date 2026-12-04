import type { AgentRecord } from "@w4/events";
import { Check, Pencil } from "lucide-react";
import { AgentAvatar } from "@/components/common/AgentAvatar";
import { PickImageButton } from "@/components/common/PickImageButton";
import { nickname, pictureOverride, saveContact } from "@/core/contacts";
import { useMediaUrl } from "@/hooks/useMedia";
import { useContacts } from "@/stores/contacts";
import { useUi } from "@/stores/ui";

function Face({ url }: { url: string }) {
  const src = useMediaUrl(url, 256);
  return src ? <img src={src} alt="" className="h-full w-full object-cover" draggable={false} /> : <span className="skeleton block h-full w-full" />;
}

function Option({ selected, label, onClick, children }: { selected: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} aria-label={`Show ${label}`} title={label} className="flex w-[64px] flex-col items-center gap-1">
      <span className={`relative block h-[56px] w-[56px] overflow-hidden rounded-[12px] ${selected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line hover:ring-lavender-card-line"}`}>
        {children}
        {selected && (
          <span className="absolute right-0.5 bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
            <Check size={10} />
          </span>
        )}
      </span>
      <span className="w-full truncate text-center text-[11px] text-muted">{label}</span>
    </button>
  );
}

/**
 * Pick how an agent looks to you: one of the pictures it ships, its emoji
 * tile, or your own photo (cropped to its tile). Saved at once; only you see it.
 */
export function PicturePicker({ agent }: { agent: AgentRecord }) {
  const chosen = useContacts((s) => s.overrides[agent.mxid]?.avatar);
  const mine = useContacts((s) => s.overrides[agent.mxid]?.name);
  const pictures = agent.pictures;
  const emoji = !/^(https?:|mxc:)/.test(agent.avatar) ? agent.avatar : null;
  const own = chosen && chosen !== "emoji" && !pictures.some((p) => p.url === chosen) ? chosen : null;
  const pick = (avatar: string | null, label: string) =>
    saveContact(agent.mxid, { avatar })
      .then(() => useUi.getState().toast(`${mine ?? agent.name} now shows with ${label.toLowerCase()}`, "success"))
      .catch(() => useUi.getState().toast("Couldn't save that right now.", "error"));
  const current = (url: string, i: number) => chosen === url || (i === 0 && !chosen);
  return (
    <div>
      <div className="flex flex-wrap items-start gap-2">
        {pictures.map((p, i) => (
          <Option key={p.url} selected={current(p.url, i)} label={p.label || `Picture ${i + 1}`} onClick={() => void pick(i === 0 ? null : p.url, p.label || "this picture")}>
            <Face url={p.url} />
          </Option>
        ))}
        {emoji && (
          <Option selected={chosen === "emoji" || (!pictures.length && !chosen)} label="Emoji" onClick={() => void pick(pictures.length ? "emoji" : null, "its emoji")}>
            <AgentAvatar size={56} color={agent.color} emoji={emoji} rounded="lg" />
          </Option>
        )}
        {own && (
          <Option selected label="Your photo" onClick={() => undefined}>
            <Face url={own} />
          </Option>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <PickImageButton shape="rounded" title={`A picture for ${agent.name}`} variant="ghost" onPicked={(mxc) => pick(mxc, "your photo")}>
          Upload your own
        </PickImageButton>
        <button
          type="button"
          onClick={() => useUi.getState().set({ modal: { type: "personalize", userId: agent.mxid } })}
          className="inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[13px] text-ink-2 hover:bg-hover"
        >
          <Pencil size={13} /> {nickname(agent.mxid) ? `You call it ${nickname(agent.mxid)}` : "Give it your own name"}
        </button>
        {pictureOverride(agent.mxid) && (
          <button type="button" onClick={() => void pick(null, "its own picture")} className="text-[12px] text-muted hover:underline">
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
