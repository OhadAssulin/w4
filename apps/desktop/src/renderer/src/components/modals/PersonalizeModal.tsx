// Your name and picture for someone (a person or an agent). Only you see them.
import type { AgentRecord } from "@w4/events";
import { Check, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { AgentAvatar } from "@/components/common/AgentAvatar";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { Modal } from "@/components/common/Modal";
import { PickImageButton } from "@/components/common/PickImageButton";
import { nickname, pictureOverride, saveContact } from "@/core/contacts";
import { agentRecord, fallbackName } from "@/core/identity";
import { useMediaUrl } from "@/hooks/useMedia";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/** An option: a picture URL, "emoji" (the agent's emoji tile) or null (their own picture). */
type Choice = string | null;

function useOriginal(userId: string): { name: string; picture: string | null; agent: AgentRecord | undefined } {
  const friends = useSocial((s) => s.friends);
  const rooms = useRooms((s) => s.rooms);
  useAgents((s) => s.catalog);
  return useMemo(() => {
    const agent = agentRecord(userId);
    if (agent) return { name: agent.name, picture: null, agent };
    const friend = friends.find((f) => f.profile.userId === userId)?.profile;
    if (friend) return { name: friend.displayName, picture: friend.avatarUrl, agent: undefined };
    for (const r of Object.values(rooms)) {
      const m = r.members.find((x) => x.userId === userId);
      if (m) return { name: m.realName ?? m.name, picture: m.avatarUrl, agent: undefined };
    }
    return { name: fallbackName(userId), picture: null, agent: undefined };
  }, [userId, friends, rooms]);
}

function Tile({ selected, label, onClick, children, round }: { selected: boolean; label: string; onClick: () => void; children: React.ReactNode; round: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} aria-label={label} title={label} className="flex w-[76px] flex-col items-center gap-1.5">
      <span className={`relative flex h-[64px] w-[64px] items-center justify-center overflow-hidden ${round ? "rounded-full" : "rounded-[14px]"} ${selected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line"}`}>
        {children}
        {selected && (
          <span className="absolute right-1 bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
            <Check size={11} />
          </span>
        )}
      </span>
      <span className="w-full truncate text-center text-[11px] text-muted">{label}</span>
    </button>
  );
}

function Picture({ url, round }: { url: string; round: boolean }) {
  const src = useMediaUrl(url, 256);
  return src ? <img src={src} alt="" className={`h-full w-full object-cover ${round ? "rounded-full" : ""}`} draggable={false} /> : <span className="skeleton h-full w-full" />;
}

/** The pictures to pick from: the agent's own (or the person's photo), its emoji, and one you uploaded. */
function PictureChoices(props: { agent: AgentRecord | undefined; original: { name: string; picture: string | null }; choice: Choice; uploaded: string | null; onChoose: (c: Choice) => void }) {
  const { agent, original, choice, uploaded, onChoose: setChoice } = props;
  const round = !agent;
  const pictures = agent?.pictures ?? [];
  return (
    <div className="flex flex-wrap gap-2">
      {agent ? (
        <>
          {pictures.map((p, i) => (
            <Tile key={p.url} selected={choice === p.url || (i === 0 && choice === null)} label={p.label || `Picture ${i + 1}`} onClick={() => setChoice(i === 0 ? null : p.url)} round={false}>
              <Picture url={p.url} round={false} />
            </Tile>
          ))}
          {!/^(https?:|mxc:)/.test(agent.avatar) && (
            <Tile selected={choice === "emoji" || (!pictures.length && choice === null)} label="Emoji" onClick={() => setChoice(pictures.length ? "emoji" : null)} round={false}>
              <AgentAvatar size={64} color={agent.color} emoji={agent.avatar} rounded="lg" />
            </Tile>
          )}
        </>
      ) : (
        <Tile selected={choice === null} label="Their photo" onClick={() => setChoice(null)} round>
          {original.picture ? <Picture url={original.picture} round /> : <span className="text-[22px] font-semibold text-muted">{original.name.slice(0, 1).toUpperCase()}</span>}
        </Tile>
      )}
      {uploaded && (
        <Tile selected={choice === uploaded} label="Your photo" onClick={() => setChoice(uploaded)} round={round}>
          <Picture url={uploaded} round={round} />
        </Tile>
      )}
    </div>
  );
}

export function PersonalizeModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const original = useOriginal(userId);
  const agent = original.agent;
  const round = !agent;
  const [name, setName] = useState(nickname(userId) ?? "");
  const [choice, setChoice] = useState<Choice>(pictureOverride(userId) ?? null);
  const [busy, setBusy] = useState(false);
  const pictures = agent?.pictures ?? [];
  // A photo you uploaded (not one of the agent's own) stays offered.
  const own = choice && choice !== "emoji" && !pictures.some((p) => p.url === choice) ? choice : null;
  const [uploaded, setUploaded] = useState<string | null>(own);
  const defaultChoice: Choice = null;
  const isDefault = (c: Choice) => c === defaultChoice || (agent && pictures[0]?.url === c);

  const save = async () => {
    setBusy(true);
    try {
      // The agent's first picture (or the person's own photo) is the default: store nothing.
      await saveContact(userId, { name: name.trim() || null, avatar: isDefault(choice) ? null : choice });
      useUi.getState().toast(name.trim() ? `Saved. You'll see ${name.trim()}.` : "Saved", "success");
      onClose();
    } catch {
      useUi.getState().toast("Couldn't save that right now.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Name and picture for ${original.name}`}
      subtitle="Only you see what you choose here. Messages others read keep their real name."
      onClose={onClose}
      width={500}
      footer={
        <>
          {(nickname(userId) || pictureOverride(userId)) && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto"
              icon={<RotateCcw size={14} />}
              onClick={() => {
                setName("");
                setChoice(null);
              }}
            >
              Use theirs
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-5 px-6 pt-1 pb-5">
        <TextField
          label="What you call them"
          value={name}
          maxLength={60}
          placeholder={original.name}
          hint={name.trim() && name.trim() !== original.name ? `Their real name stays ${original.name}.` : "Leave empty to use their own name."}
          onChange={(e) => setName(e.target.value)}
        />
        <div>
          <p className="mb-2.5 text-[13px] font-medium text-ink-2">Picture</p>
          <PictureChoices agent={agent} original={original} choice={choice} uploaded={uploaded} onChoose={setChoice} />
          <PickImageButton
            shape={round ? "circle" : "rounded"}
            title={`A picture for ${original.name}`}
            className="mt-3"
            onPicked={(mxc) => {
              setUploaded(mxc);
              setChoice(mxc);
            }}
          >
            Upload your own
          </PickImageButton>
        </div>
      </div>
    </Modal>
  );
}
