// A profile's name, emoji and colour; create one, edit it, or delete it.
import { ProfileEmoji } from "./ProfileIcon";
import { HOME_PROFILE } from "@w4/events";
import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { Modal } from "@/components/common/Modal";
import { createProfile, currentProfiles, deleteProfile, PROFILE_COLORS, updateProfile } from "@/core/profiles";
import { useUi } from "@/stores/ui";

const EMOJI = ["🏠", "💼", "🌱", "🎨", "🎓", "🏃", "✈️", "🧪", "🎮", "📚", "👪", "⭐"];

export function ProfileModal({ id, onClose }: { id?: string; onClose: () => void }) {
  const existing = id ? currentProfiles().find((p) => p.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? "");
  const [emoji, setEmoji] = useState(existing?.emoji ?? EMOJI[3]!);
  const [color, setColor] = useState(existing?.color ?? PROFILE_COLORS[3]!);
  const [busy, setBusy] = useState(false);
  const toast = useUi.getState().toast;
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      if (existing) await updateProfile(existing.id, { name: name.trim(), emoji, color });
      else await createProfile({ name, emoji, color });
      toast(existing ? `${name.trim()} saved` : `${name.trim()} is ready. New conversations and sites you open here stay in it.`, "success");
      onClose();
    } catch {
      toast("Couldn't save the profile. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!existing || !confirm(`Delete ${existing.name}? Its conversations and websites move to Personal.`)) return;
    await deleteProfile(existing.id).catch(() => toast("Couldn't delete it. Try again.", "error"));
    onClose();
  };
  return (
    <Modal
      title={existing ? `Edit ${existing.name}` : "New profile"}
      subtitle="Like a space in Arc: its own conversations, websites and website logins."
      onClose={onClose}
      width={460}
      footer={
        <>
          {existing && existing.id !== HOME_PROFILE && (
            <Button variant="ghost" size="sm" className="mr-auto text-danger" icon={<Trash2 size={14} />} onClick={() => void remove()}>
              Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => void save()}>
            {existing ? "Save" : "Create profile"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-5 px-6 pt-1 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <TextField label="Name" value={name} maxLength={30} placeholder="Side project" autoFocus onChange={(e) => setName(e.target.value)} />
        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-2">Emoji</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Emoji">
            {EMOJI.map((e) => (
              <button
                key={e}
                type="button"
                role="radio"
                aria-checked={emoji === e}
                aria-label={e}
                onClick={() => setEmoji(e)}
                className={`flex h-10 w-10 items-center justify-center rounded-[10px] text-[20px] transition-colors ${emoji === e ? "bg-lavender-card ring-2 ring-accent" : "hover:bg-hover"}`}
              >
                <ProfileEmoji emoji={e} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-2">Colour</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
            {PROFILE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-surface"
                style={{ background: c, boxShadow: color === c ? `0 0 0 2px var(--w4-surface), 0 0 0 4px ${c}` : undefined }}
              >
                {color === c && <Check size={15} />}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
