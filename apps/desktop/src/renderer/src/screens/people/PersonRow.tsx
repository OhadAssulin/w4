import type { Friend, Profile } from "@w4/events";
import { Ban, Ellipsis, MessageCircle, Pencil, UserMinus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { Menu } from "@/components/common/Menu";
import { api, errorMessage } from "@/core/api";
import { ensureDm } from "@/core/matrix/rooms-admin";
import { loadSocial } from "@/core/social";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { useContacts } from "@/stores/contacts";
import { nickname } from "@/core/contacts";

export function PersonRow({ profile, note, children }: { profile: Profile; note?: ReactNode; children?: ReactNode }) {
  useContacts((s) => s.overrides[profile.userId]);
  const mine = nickname(profile.userId);
  return (
    <div className="flex min-h-[64px] items-center gap-3 border-b border-line-soft px-4 py-2.5 last:border-b-0">
      <Avatar userId={profile.userId} name={mine ?? profile.displayName} url={profile.avatarUrl} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium text-ink">
          {mine ?? profile.displayName}
          {mine && mine !== profile.displayName && <span className="ml-1.5 text-[13px] font-normal text-muted">({profile.displayName})</span>}
        </p>
        <p className="truncate text-[13px] text-muted">
          {[profile.handle ? `@${profile.handle}` : null, note ?? (profile.bio || null)].filter(Boolean).map((part, i) => (
            <span key={i}>
              {i > 0 && " · "}
              {part}
            </span>
          ))}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Opens (or creates) the encrypted DM with a friend and records it with the API. */
export async function messageFriend(friend: Friend): Promise<void> {
  const known = friend.dmRoomId && useRooms.getState().rooms[friend.dmRoomId] ? friend.dmRoomId : null;
  const roomId = known ?? (await ensureDm(friend.profile.userId)).roomId;
  if (roomId !== friend.dmRoomId) await api.setDm(friend.profile.userId, roomId).catch(() => undefined);
  useUi.getState().go({ type: "room", roomId });
}

export function FriendRow({ friend }: { friend: Friend }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useUi((s) => s.toast);
  const p = friend.profile;
  const run = (fn: () => Promise<unknown>, done: string) =>
    void fn()
      .then(() => {
        toast(done);
        return loadSocial();
      })
      .catch((err) => toast(errorMessage(err), "error"));
  return (
    <PersonRow profile={p}>
      <Button
        size="sm"
        icon={<MessageCircle size={14} />}
        loading={busy}
        onClick={() => {
          setBusy(true);
          void messageFriend(friend)
            .catch(() => toast("Couldn't open the conversation. Try again.", "error"))
            .finally(() => setBusy(false));
        }}
      >
        Message
      </Button>
      <button
        type="button"
        aria-label={`More options for ${p.displayName}`}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        className="flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-hover hover:text-ink"
      >
        <Ellipsis size={16} />
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          align="end"
          onClose={() => setAnchor(null)}
          items={[
            {
              label: "Name and picture…",
              icon: <Pencil size={15} />,
              onSelect: () => useUi.getState().set({ modal: { type: "personalize", userId: p.userId } }),
            },
            {
              label: "Remove friend",
              icon: <UserMinus size={15} />,
              onSelect: () => confirm(`Remove ${p.displayName} from your friends?`) && run(() => api.unfriend(p.userId), `${p.displayName} removed`),
            },
            {
              label: "Block",
              icon: <Ban size={15} />,
              danger: true,
              onSelect: () =>
                confirm(`Block ${p.displayName}? They won't be able to find you or message you.`) && run(() => api.block(p.userId), `${p.displayName} blocked`),
            },
          ]}
        />
      )}
    </PersonRow>
  );
}
