// Settings → Shortcuts: the ones you can change (showing or hiding the title bar
// and the address bar), then W4's own, for reference.
import { aiShortcutOn, mac, SHORTCUT_NAMES } from "@/core/shortcuts";
import { useAi } from "@/core/ai/store";
import { chordLabel, reservedChords, SHORTCUT_IDS, type ShortcutId } from "../../../../shared/shortcuts";
import { Card, Row, Section } from "./parts";
import { ShortcutField } from "./ShortcutField";
import { useBrand } from "@/core/brand";

const ABOUT: Record<ShortcutId, string> = {
  "toggle-title-bar": "The one you're looking at: in a conversation, every conversation's; on a website, every website's. Hidden, it slides down when you point at the top.",
  "toggle-address-bar": "Websites' address bar, on every website and in conversations' website areas. ⌘L still shows it to type in.",
  "summarize-conversation": "App AI: a summary of the conversation you're in, from your model. Only while App AI is on.",
};

/** W4's own shortcuts, one row per thing they do ("Back: ⌘[ ⌘←"). */
function ownShortcuts(brand: string): { what: string; keys: string[] }[] {
  const rows: { what: string; keys: string[] }[] = [];
  for (const r of reservedChords(mac, brand).filter((r) => r.own)) {
    const key = r.label ?? chordLabel(r.chord, mac);
    const row = rows.find((x) => x.what === r.what);
    if (row) row.keys.push(key);
    else rows.push({ what: r.what, keys: [key] });
  }
  return rows;
}

export function ShortcutsTab() {
  // App AI's shortcuts come and go with it.
  useAi((s) => s.state);
  const { name: brand } = useBrand();
  return (
    <>
      <Section title="Shortcuts" description={`They work anywhere in ${brand}, on a website too. Click one to change it.`}>
        <Card>
          {SHORTCUT_IDS.filter(aiShortcutOn).map((id) => (
            <Row key={id} label={SHORTCUT_NAMES[id]} description={ABOUT[id]}>
              <ShortcutField id={id} />
            </Row>
          ))}
        </Card>
      </Section>
      <Section title={`${brand}'s other shortcuts`}>
        <Card>
          {ownShortcuts(brand).map((r) => (
            <div key={r.what} className="flex min-h-[44px] items-center gap-4 border-b border-line-soft px-4 py-2 text-[13.5px] last:border-b-0">
              <span className="min-w-0 flex-1 text-ink-2">{r.what}</span>
              {r.keys.map((k) => (
                <kbd key={k} className="rounded-[6px] border border-line bg-bg px-2 py-0.5 font-sans text-[12.5px] font-medium tracking-[0.04em] text-ink">
                  {k}
                </kbd>
              ))}
            </div>
          ))}
        </Card>
      </Section>
    </>
  );
}
