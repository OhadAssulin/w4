// Settings → Conversations: what happens to them over time (on all your devices).
import type { ConversationPrefs } from "@w4/events";
import { Pin, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Toggle } from "@/components/common/Fields";
import { saveConversationPrefs, useConversationPrefs } from "@/core/conversation-prefs";
import { DAY_MS } from "@/core/quiet-rooms";
import { useUi } from "@/stores/ui";
import { Card, Row, Section } from "./parts";

const MAX_DAYS = 3650;

function save(patch: Partial<ConversationPrefs>): void {
  void saveConversationPrefs(patch).catch(() => useUi.getState().toast("Couldn't save that. Try again.", "error"));
}

/** How many days without activity; saved when you leave the field (or press Enter). */
function DaysField({ days, disabled }: { days: number; disabled: boolean }) {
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
    save({ deleteAfterDays: n });
  };
  return (
    <label className={`flex shrink-0 items-center gap-2 text-[13px] text-muted ${disabled ? "opacity-50" : ""}`}>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_DAYS}
        aria-label="Days without activity"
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

/** While auto-delete's clock is still young: from when anything can go. */
function firstDeletion(prefs: ConversationPrefs): string | null {
  if (!prefs.autoDelete || prefs.deleteSince === undefined) return null;
  const at = prefs.deleteSince + prefs.deleteAfterDays * DAY_MS;
  return at > Date.now() ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : null;
}

export function ConversationsTab() {
  const prefs = useConversationPrefs((s) => s.prefs);
  const from = firstDeletion(prefs);
  return (
    <Section title="Conversations" description="What happens to your conversations over time. The same on all your devices.">
      <Card>
        <Row icon={<Pin size={17} />} label="Pin new conversations" description="Conversations you start go straight into Pinned, at the end.">
          <Toggle label="Pin new conversations" checked={prefs.autoPin} onChange={(autoPin) => save({ autoPin })} />
        </Row>
        <Row
          icon={<Trash2 size={17} />}
          label="Delete quiet conversations"
          description={
            <>
              Conversations that aren't pinned are deleted after {prefs.deleteAfterDays} {prefs.deleteAfterDays === 1 ? "day" : "days"} without activity, as if you
              deleted them: you leave them. Pinned ones stay, and so do the ones in a pinned folder.
              {from && <> Nothing is deleted before {from}.</>}
            </>
          }
        >
          <div className="flex items-center gap-4 max-[700px]:justify-between">
            <DaysField days={prefs.deleteAfterDays} disabled={!prefs.autoDelete} />
            <Toggle label="Delete quiet conversations" checked={prefs.autoDelete} onChange={(autoDelete) => save({ autoDelete })} />
          </div>
        </Row>
      </Card>
    </Section>
  );
}
