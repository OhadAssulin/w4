import type { Profile } from "@w4/events";
import { Check, Copy, Link, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { SearchField } from "@/screens/people/SearchField";
import { api, errorMessage } from "@/core/api";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Accent, PreviewStage, StepHeading } from "./OnboardingFrame";

export function FriendsPreview() {
  const faces = [
    { id: "@maya:p", name: "Maya" },
    { id: "@noa:p", name: "Noa" },
    { id: "@leo:p", name: "Leo" },
  ];
  return (
    <PreviewStage>
      <div className="flex -space-x-2">
        {faces.map((f) => (
          <span key={f.id} className="rounded-full ring-2 ring-white">
            <Avatar userId={f.id} name={f.name} size={36} />
          </span>
        ))}
      </div>
      <h2 className="mt-6 text-[23px] font-semibold tracking-[-0.03em] text-[#302c3c]">Better with your people.</h2>
      <p className="mt-4 text-[14px] leading-[23px] text-[#918695]">
        Plan a trip, pick a guitar, split a dinner — with friends and agents in the same conversation, using the same apps.
      </p>
    </PreviewStage>
  );
}

export function useUserSearch(query: string): { results: Profile[]; searching: boolean } {
  const me = useSession((s) => s.userId);
  const [results, setResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let live = true;
    const t = setTimeout(() => {
      api
        .searchUsers(q)
        .then((r) => live && setResults(r.filter((p) => p.userId !== me && !p.isAgent)))
        .catch(() => live && setResults([]))
        .finally(() => live && setSearching(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, me]);
  return { results, searching };
}

function ResultRow({ profile }: { profile: Profile }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const add = async () => {
    setState("busy");
    try {
      await api.sendRequest(profile.userId);
      setState("sent");
    } catch (err) {
      setState("idle");
      useUi.getState().toast(errorMessage(err), "error");
    }
  };
  return (
    <div className="flex h-14 items-center gap-3 px-1">
      <Avatar userId={profile.userId} name={profile.displayName} url={profile.avatarUrl} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-ink">{profile.displayName}</span>
        {profile.handle && <span className="block truncate text-[13px] text-muted">@{profile.handle}</span>}
      </span>
      {state === "sent" ? (
        <span className="flex items-center gap-1 text-[13px] text-success">
          <Check size={14} /> Requested
        </span>
      ) : (
        <Button size="sm" icon={<UserPlus size={14} />} loading={state === "busy"} onClick={() => void add()}>
          Add
        </Button>
      )}
    </div>
  );
}

export function InviteLinkBox() {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useUi((s) => s.toast);
  const create = async () => {
    setBusy(true);
    try {
      setUrl((await api.createInvite()).url);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  if (!url) {
    return (
      <Button icon={<Link size={15} />} loading={busy} onClick={() => void create()}>
        Invite with a link
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-[10px] border border-line bg-surface py-1.5 pr-1.5 pl-3">
      <span className="selectable min-w-0 flex-1 truncate font-mono text-[13px] text-ink-2">{url}</span>
      <Button
        size="sm"
        variant="soft"
        icon={<Copy size={14} />}
        onClick={() => void navigator.clipboard.writeText(url).then(() => toast("Invite link copied — it works for 14 days"))}
      >
        Copy
      </Button>
    </div>
  );
}

export function StepFriends({ onDone }: { onDone: () => void }) {
  const [query, setQuery] = useState("");
  const { results, searching } = useUserSearch(query);
  return (
    <div>
      <StepHeading lead="Add people you know by their handle, or send them a link. You can always do this later from People.">
        Find your <Accent>people.</Accent>
      </StepHeading>
      <SearchField
        className="mt-8"
        autoFocus
        placeholder="Search by name or @handle"
        aria-label="Search people"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="mt-2 max-h-[232px] overflow-y-auto">
        {results.map((p) => (
          <ResultRow key={p.userId} profile={p} />
        ))}
        {!searching && query.trim().length >= 2 && results.length === 0 && (
          <p className="px-1 py-3 text-[13px] text-muted">No one found. Invite them with a link instead.</p>
        )}
      </div>
      <div className="mt-4">
        <InviteLinkBox />
      </div>
      <div className="mt-8 flex items-center gap-4">
        <Button variant="cta" size="lg" className="min-w-[160px]" onClick={onDone}>
          Done
        </Button>
        <button type="button" onClick={onDone} className="text-[15px] text-[#a68db0] hover:text-accent">
          Skip for now
        </button>
      </div>
    </div>
  );
}
