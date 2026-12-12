// Settings → Conversations: what happens to them over time (on all your devices).
import type { ConversationPrefs } from "@w4/events";
import { AppWindow, Globe, Pin, Trash2, UsersRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Toggle } from "@/components/common/Fields";
import { saveConversationPrefs, useConversationPrefs } from "@/core/conversation-prefs";
import { savePrivacyPrefs, usePrivacy } from "@/core/privacy";
import { DAY_MS } from "@/core/quiet-rooms";
import { useUi } from "@/stores/ui";
import { Card, Row, Section } from "./parts";

const MAX_DAYS = 3650;

function save(patch: Partial<ConversationPrefs>): void {
  void saveConversationPrefs(patch).catch(() => useUi.getState().toast("Couldn't save that. Try again.", "error"));
}

type DaysKey = "deleteAfterDays" | "deleteSitesAfterDays" | "deleteAppsAfterDays";

/** How many days without activity; saved when you leave the field (or press Enter). */
function DaysField({ days, field, label, disabled }: { days: number; field: DaysKey; label: string; disabled: boolean }) {
  const [text, setText] = useState(String(days));
  // What was last saved: Enter saves, and the blur that follows mustn't save it again.
  const saved = useRef(days);
  useEffect(() => {
    saved.current = days;
    setText(String(days));
  }, [days]);
  const commit = () => {
    const n = Math.round(Number(text));
    if (!Number.isFinite(n) || n < 1 || n > MAX_DAYS) return setText(String(days));
    setText(String(n));
    if (n === saved.current) return;
    saved.current = n;
    save({ [field]: n });
  };
  return (
    <label className={`flex shrink-0 items-center gap-2 text-[13px] text-muted ${disabled ? "opacity-50" : ""}`}>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_DAYS}
        aria-label={label}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // Saved here, not only on blur: a window in the background gets no blur event.
          if (e.key !== "Enter") return;
          commit();
          e.currentTarget.blur();
        }}
        className="h-9 w-[76px] rounded-[8px] border border-line bg-surface px-2.5 text-[14px] text-ink outline-none focus:border-lavender-card-line"
      />
      days
    </label>
  );
}

/** While an auto-delete's clock is still young: from when anything can go. */
function firstDeletion(on: boolean, since: number | undefined, days: number): string | null {
  if (!on || since === undefined) return null;
  const at = since + days * DAY_MS;
  return at > Date.now() ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : null;
}

const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export function ConversationsTab() {
  const prefs = useConversationPrefs((s) => s.prefs);
  const chatsFrom = firstDeletion(prefs.autoDelete, prefs.deleteSince, prefs.deleteAfterDays);
  const sitesFrom = firstDeletion(prefs.autoDeleteSites, prefs.deleteSitesSince, prefs.deleteSitesAfterDays);
  const appsFrom = firstDeletion(prefs.autoDeleteApps, prefs.deleteAppsSince, prefs.deleteAppsAfterDays);
  return (
    <Section title="Conversations" description="What happens to your conversations over time. The same on all your devices.">
      <Card>
        <Row icon={<Pin size={17} />} label="Pin new conversations" description="Conversations you start go straight into Pinned, at the end.">
          <Toggle label="Pin new conversations" checked={prefs.autoPin} onChange={(autoPin) => save({ autoPin })} />
        </Row>
        <Row
          icon={<Trash2 size={17} />}
          label="Delete quiet chats"
          description={
            <>
              Chats that aren't pinned are deleted after {daysText(prefs.deleteAfterDays)} without activity, as if you deleted them: you leave them.
              Favorites and pinned ones stay, and so do the ones in a pinned folder.
              {chatsFrom && <> Nothing is deleted before {chatsFrom}.</>}
            </>
          }
        >
          <div className="flex items-center gap-4 max-[700px]:justify-between">
            <DaysField days={prefs.deleteAfterDays} field="deleteAfterDays" label="Days without activity" disabled={!prefs.autoDelete} />
            <Toggle label="Delete quiet chats" checked={prefs.autoDelete} onChange={(autoDelete) => save({ autoDelete })} />
          </div>
        </Row>
        <Row
          icon={<Globe size={17} />}
          label="Delete quiet websites"
          description={
            <>
              Open websites that aren't pinned close after {daysText(prefs.deleteSitesAfterDays)} without being used, on each of your devices.
              Favorites and pinned ones stay.
              {sitesFrom && <> Nothing closes before {sitesFrom}.</>}
            </>
          }
        >
          <div className="flex items-center gap-4 max-[700px]:justify-between">
            <DaysField days={prefs.deleteSitesAfterDays} field="deleteSitesAfterDays" label="Days unused" disabled={!prefs.autoDeleteSites} />
            <Toggle label="Delete quiet websites" checked={prefs.autoDeleteSites} onChange={(autoDeleteSites) => save({ autoDeleteSites })} />
          </div>
        </Row>
        <Row
          icon={<AppWindow size={17} />}
          label="Delete quiet apps"
          description={
            <>
              Agents' apps you made sidebar tabs of close after {daysText(prefs.deleteAppsAfterDays)} without being opened, unless they're pinned or
              favorites. The apps stay in their conversations. Off: they stay until you close them.
              {appsFrom && <> Nothing closes before {appsFrom}.</>}
            </>
          }
        >
          <div className="flex items-center gap-4 max-[700px]:justify-between">
            <DaysField days={prefs.deleteAppsAfterDays} field="deleteAppsAfterDays" label="Days not opened" disabled={!prefs.autoDeleteApps} />
            <Toggle label="Delete quiet apps" checked={prefs.autoDeleteApps} onChange={(autoDeleteApps) => save({ autoDeleteApps })} />
          </div>
        </Row>
      </Card>
      <GroupsCard />
    </Section>
  );
}

/** Who may add you to groups without asking (w4.privacy). */
function GroupsCard() {
  const contactsAdd = usePrivacy((s) => s.prefs.contactsAddToGroups);
  const toggle = (contactsAddToGroups: boolean) =>
    void savePrivacyPrefs({ contactsAddToGroups }).catch(() => useUi.getState().toast("Couldn't save that. Try again.", "error"));
  return (
    <Card className="mt-3">
      <Row
        icon={<UsersRound size={17} />}
        label="Contacts can add you to groups"
        description={
          <>
            Your contacts, and agents acting for them, add you to groups straight away. Turn this off and their invites wait in Invites for you to
            accept, like anyone else&apos;s. Direct chats from your contacts always come straight in.
          </>
        }
      >
        <Toggle label="Contacts can add you to groups" checked={contactsAdd} onChange={toggle} />
      </Row>
    </Card>
  );
}
