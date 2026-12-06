// What an area shows, while editing a layout: the conversation, a topic (or a new
// one), one of the agents' apps, or a website (everyone follows the editors there).
import type { AreaKind } from "@w4/events";
import { AppWindow, Globe, Hash, MessageCircle, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { Popover } from "@/components/common/Popover";
import { createTopic, renameTopic, shareSite } from "@/core/layout/actions";
import { appsOf, toWebUrl, topicsOf } from "@/core/layout/layout-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useUi } from "@/stores/ui";

export type AreaChoice = { kind: AreaKind; ref?: string };

function Choice({ icon, label, onPick, current }: { icon: ReactNode; label: string; onPick: () => void; current?: boolean }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={current}
      onClick={onPick}
      className={`flex h-8 w-full items-center gap-2 rounded-[7px] px-2 text-left text-[13px] text-ink hover:bg-hover ${current ? "bg-lavender-card font-medium" : ""}`}
    >
      <span className="flex w-4 shrink-0 justify-center text-accent-icon">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{children}</p>;

export function AreaPicker(props: { room: RoomSummary; timeline: RoomTimeline; areaId: string; current: AreaChoice; anchor: DOMRect; onPick: (c: AreaChoice) => void; onClose: () => void }) {
  const { room, timeline, areaId, current, anchor, onPick, onClose } = props;
  const [topic, setTopic] = useState("");
  const [address, setAddress] = useState("");
  // The topic this area shows, if you started it: you can rename it here.
  const ownTopic = current.kind === "chat" && current.ref ? timeline.items.find((i) => i.id === current.ref && i.kind === "message" && i.isMine && i.topic) : undefined;
  const [rename, setRename] = useState("");
  const [busy, setBusy] = useState(false);
  const topics = topicsOf(timeline);
  const apps = appsOf(timeline);
  const run = async (fn: () => Promise<AreaChoice>) => {
    setBusy(true);
    try {
      onPick(await fn());
    } catch {
      useUi.getState().toast("Couldn't do that. Check your connection and try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const is = (kind: AreaKind, ref?: string) => current.kind === kind && current.ref === ref;
  return (
    <Popover anchor={anchor} onClose={onClose} side="below" align="start" label="What this area shows" menu>
      <div className="scroll-thin max-h-[70vh] w-[300px] overflow-y-auto rounded-[12px] border border-line bg-surface p-1.5 shadow-[0_18px_44px_-18px_rgba(37,25,52,0.35)]" role="menu" aria-label="What this area shows">
        <Heading>Chat</Heading>
        <Choice icon={<MessageCircle size={14} />} label="The conversation" current={is("chat")} onPick={() => onPick({ kind: "chat" })} />
        {topics.map((t) => (
          <Choice key={t.id} icon={<Hash size={14} />} label={t.title} current={is("chat", t.id)} onPick={() => onPick({ kind: "chat", ref: t.id })} />
        ))}
        <form
          className="flex items-center gap-1.5 px-2 py-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (topic.trim()) void run(async () => ({ kind: "chat", ref: await createTopic(room.roomId, topic) }));
          }}
        >
          <Plus size={14} className="shrink-0 text-accent-icon" />
          <input aria-label="Topic name" placeholder="New topic…" value={topic} maxLength={60} onChange={(e) => setTopic(e.target.value)} className="h-7 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-2 text-[13px] outline-none focus:border-lavender-card-line" />
          <Button size="sm" type="submit" disabled={!topic.trim() || busy}>
            Create topic
          </Button>
        </form>
        {ownTopic && (
          <form
            className="flex items-center gap-1.5 px-2 py-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (rename.trim()) void run(async () => (await renameTopic(room.roomId, ownTopic.id, rename), current));
            }}
          >
            <Hash size={14} className="shrink-0 text-accent-icon" />
            <input aria-label="New name for this topic" placeholder="Rename this topic…" value={rename} maxLength={60} onChange={(e) => setRename(e.target.value)} className="h-7 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-2 text-[13px] outline-none focus:border-lavender-card-line" />
            <Button size="sm" type="submit" disabled={!rename.trim() || busy}>
              Rename topic
            </Button>
          </form>
        )}
        <Heading>Apps</Heading>
        {apps.length === 0 && <p className="px-2 pb-1 text-[12.5px] text-muted">No apps here yet. Ask an agent to make one.</p>}
        {apps.map((a) => (
          <Choice key={a.id} icon={<NamedIcon name={a.card.icon} size={14} />} label={a.card.title} current={is("app", a.id)} onPick={() => onPick({ kind: "app", ref: a.id })} />
        ))}
        <Heading>Website</Heading>
        <form
          className="flex items-center gap-1.5 px-2 pt-1 pb-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (address.trim()) void run(async () => ({ kind: "website", ref: await shareSite(room.roomId, areaId, toWebUrl(address)) }));
          }}
        >
          <Globe size={14} className="shrink-0 text-accent-icon" />
          <input aria-label="Website address" placeholder="example.com" value={address} onChange={(e) => setAddress(e.target.value)} className="h-7 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-2 text-[13px] outline-none focus:border-lavender-card-line" />
          <Button size="sm" type="submit" disabled={!address.trim() || busy} icon={<AppWindow size={13} />}>
            Show website
          </Button>
        </form>
      </div>
    </Popover>
  );
}
