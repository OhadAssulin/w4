// People: friends, requests, adding by handle, invite links and blocks.
import type { FriendRequest, Profile } from "@w4/events";
import { Check, RefreshCw, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { api, errorMessage } from "@/core/api";
import { loadSocial } from "@/core/social";
import { asContact, findByContact } from "@/core/contact-lookup";
import { InviteLinkBox, useUserSearch } from "@/screens/onboarding/StepFriends";
import { Card, Section, ScreenHeader } from "@/screens/settings/parts";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";
import { FriendRow, PersonRow } from "./PersonRow";
import { SearchField } from "./SearchField";
import { useBrand } from "@/core/brand";

function useAction() {
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await fn();
      if (done) toast(done, "success");
      await loadSocial();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

/** By name or @handle, or (typed as one) by email or phone number: only its hash leaves the device. */
function usePeopleSearch(query: string): { results: Profile[]; searching: boolean; byContact: boolean } {
  const contact = asContact(query) !== null;
  const byName = useUserSearch(contact ? "" : query);
  const [found, setFound] = useState<{ results: Profile[]; searching: boolean }>({ results: [], searching: false });
  useEffect(() => {
    if (!contact) return setFound({ results: [], searching: false });
    let live = true;
    setFound({ results: [], searching: true });
    const t = setTimeout(() => {
      findByContact(query)
        .then((results) => live && setFound({ results, searching: false }))
        .catch(() => live && setFound({ results: [], searching: false }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, contact]);
  return contact ? { ...found, byContact: true } : { ...byName, byContact: false };
}

function AddPeople() {
  const [query, setQuery] = useState("");
  const { results, searching, byContact } = usePeopleSearch(query);
  const { friends, outgoing } = useSocial();
  const { busy, run } = useAction();
  const { name: brand } = useBrand();
  const status = (p: Profile) =>
    friends.some((f) => f.profile.userId === p.userId) ? "friend" : outgoing.some((r) => r.to.userId === p.userId) ? "requested" : "none";
  return (
    <Section title="Add people" description="Find people by their name, @handle, email or phone number (with its country code).">
      <SearchField placeholder="Name, @handle, email or phone" aria-label="Search people" value={query} onChange={(e) => setQuery(e.target.value)} />
      {(results.length > 0 || (!searching && query.trim().length >= 2)) && (
        <Card className="mt-3">
          {results.length === 0 && (
            <p className="px-4 py-4 text-[13px] text-muted">
              {byContact ? `No one on ${brand} with that, or they keep it private. Send them an invite link instead.` : "No one found. Send them an invite link instead."}
            </p>
          )}
          {results.map((p) => {
            const s = status(p);
            return (
              <PersonRow key={p.userId} profile={p}>
                {s === "friend" ? (
                  <span className="flex items-center gap-1 text-[13px] text-success">
                    <Check size={14} /> Friends
                  </span>
                ) : s === "requested" ? (
                  <span className="text-[13px] text-muted">Requested</span>
                ) : (
                  <Button size="sm" icon={<UserPlus size={14} />} loading={busy === p.userId} onClick={() => void run(p.userId, () => api.sendRequest(p.userId), "Friend request sent")}>
                    Add
                  </Button>
                )}
              </PersonRow>
            );
          })}
        </Card>
      )}
    </Section>
  );
}

function Requests({ incoming, outgoing }: { incoming: FriendRequest[]; outgoing: FriendRequest[] }) {
  const { busy, run } = useAction();
  return (
    <>
      {incoming.length > 0 && (
        <Section title={`Requests (${incoming.length})`} description="People who want to connect with you.">
          <Card>
            {incoming.map((r) => (
              <PersonRow key={r.id} profile={r.from} note={r.message ? `“${r.message}”` : undefined}>
                <Button size="sm" variant="primary" loading={busy === `a${r.id}`} onClick={() => void run(`a${r.id}`, () => api.acceptRequest(r.id), `You and ${r.from.displayName} are now friends`)}>
                  Accept
                </Button>
                <Button size="sm" loading={busy === `d${r.id}`} onClick={() => void run(`d${r.id}`, () => api.declineRequest(r.id))}>
                  Decline
                </Button>
              </PersonRow>
            ))}
          </Card>
        </Section>
      )}
      {outgoing.length > 0 && (
        <Section title="Sent requests">
          <Card>
            {outgoing.map((r) => (
              <PersonRow key={r.id} profile={r.to} note="Waiting for them to accept">
                <Button size="sm" variant="ghost" loading={busy === `c${r.id}`} onClick={() => void run(`c${r.id}`, () => api.cancelRequest(r.id))}>
                  Cancel
                </Button>
              </PersonRow>
            ))}
          </Card>
        </Section>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <Card>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex h-16 items-center gap-3 border-b border-line-soft px-4 last:border-b-0">
          <div className="skeleton h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3 w-32" />
            <div className="skeleton h-2.5 w-20" />
          </div>
        </div>
      ))}
    </Card>
  );
}

export function People() {
  const { friends, incoming, outgoing, blocked, loaded, error } = useSocial();
  const { name: brand } = useBrand();
  const { busy, run } = useAction();
  useEffect(() => {
    void loadSocial();
  }, []);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
      <ScreenHeader icon={<Users size={20} strokeWidth={1.6} />} title="People" />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="animate-fade-up mx-auto max-w-[720px] px-10 py-9">
          {error && (
            <p className="mb-6 flex items-center gap-3 rounded-[10px] bg-warn-soft px-4 py-3 text-[13px] text-warn-ink">
              Couldn't load your people. {error}
              <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => void loadSocial()}>
                Retry
              </Button>
            </p>
          )}
          <Requests incoming={incoming} outgoing={outgoing} />
          <div className={incoming.length + outgoing.length > 0 ? "mt-9" : ""}>
            <Section title="Friends" description={loaded && friends.length > 0 ? `${friends.length} ${friends.length === 1 ? "friend" : "friends"}` : undefined}>
              {!loaded ? (
                <ListSkeleton />
              ) : friends.length === 0 ? (
                <Card className="px-5 py-6 text-center">
                  <p className="text-[15px] font-medium text-ink">No friends yet</p>
                  <p className="mt-1 text-[13px] text-muted">Add people by their handle below, or send them an invite link.</p>
                </Card>
              ) : (
                <Card>
                  {friends.map((f) => (
                    <FriendRow key={f.profile.userId} friend={f} />
                  ))}
                </Card>
              )}
            </Section>
          </div>
          <div className="mt-9">
            <AddPeople />
          </div>
          <Section title="Invite with a link" description={`Anyone with the link can join ${brand} and become your friend. Links expire after 14 days.`}>
            <InviteLinkBox />
          </Section>
          {blocked.length > 0 && (
            <Section title="Blocked" description="Blocked people can't find you, add you or message you.">
              <Card>
                {blocked.map((p) => (
                  <PersonRow key={p.userId} profile={p}>
                    <Button size="sm" variant="ghost" loading={busy === p.userId} onClick={() => void run(p.userId, () => api.unblock(p.userId), `${p.displayName} unblocked`)}>
                      Unblock
                    </Button>
                  </PersonRow>
                ))}
              </Card>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
