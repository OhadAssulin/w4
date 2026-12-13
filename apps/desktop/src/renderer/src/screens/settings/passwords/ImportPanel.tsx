// Import from another browser (Settings → Passwords → Import…): the browsers
// on this Mac and their profiles, which W4 profile each goes into (one with the
// same name, else Personal for the main one, else a new one), what to bring,
// then the import and what came in. See docs/plan/passwords/1-import.md.
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { bridge } from "@/core/config";
import { createProfile, PROFILE_COLORS, useProfiles } from "@/core/profiles";
import { Card } from "../parts";
import type { DetectedBrowser, DetectedProfile, ImportKind, ImportPlanItem, ImportProgress, ImportSummary } from "../../../../../shared/import";
import type { SidebarProfile } from "@w4/events";
import { useBrand } from "@/core/brand";

const KINDS: { kind: ImportKind; label: string }[] = [
  { kind: "passwords", label: "Passwords" },
  { kind: "cookies", label: "Sign-ins" },
  { kind: "bookmarks", label: "Bookmarks" },
  { kind: "history", label: "History" },
];
const STEP: Record<ImportProgress["step"], string> = { keychain: "Waiting for the keychain…", passwords: "Passwords…", cookies: "Sign-ins…", bookmarks: "Bookmarks…", history: "History…" };
const n = (x: number) => x.toLocaleString("en-US");
const count = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
const NEW = "new";

interface Choice {
  on: boolean;
  /** A W4 profile id, or "new" (a new profile named after the browser's). */
  target: string;
}

const keyOf = (b: DetectedBrowser, p: DetectedProfile) => `${b.id}/${p.dir}`;
/** "Dia · Work" for dia's "Profile 1". */
function nameOf(browsers: DetectedBrowser[] | null, browser: string, dir: string): string {
  const b = browsers?.find((x) => x.id === browser);
  return `${b?.name ?? browser} · ${b?.profiles.find((p) => p.dir === dir)?.name ?? dir}`;
}
const total = (p: DetectedProfile) => Object.values(p.counts).reduce((a, b) => a + b, 0);

function defaultTarget(p: DetectedProfile, profiles: SidebarProfile[]): string {
  const same = profiles.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase());
  if (same) return same.id;
  return p.dir === "Default" ? (profiles[0]?.id ?? "personal") : NEW;
}

function summaryLine(s: ImportSummary["items"][number]): string {
  const pw = s.passwords;
  const parts = [
    pw.added > 0 && count(pw.added, "new password"),
    pw.updated > 0 && count(pw.updated, "updated password"),
    pw.skipped > 0 && `${count(pw.skipped, "password")} already here or skipped`,
    s.cookies.imported > 0 && count(s.cookies.imported, "sign-in"),
    s.bookmarks.pinned > 0 && count(s.bookmarks.pinned, "pinned site"),
    s.bookmarks.indexed > 0 && count(s.bookmarks.indexed, "bookmark"),
    s.history.imported > 0 && count(s.history.imported, "history entry", "history entries"),
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "Nothing new";
}

function ProfileRow({ browser: b, profile: p, choice: c, profiles, onChange }: { browser: DetectedBrowser; profile: DetectedProfile; choice: Choice | undefined; profiles: SidebarProfile[]; onChange: (patch: Partial<Choice>) => void }) {
  return (
    <div className="flex min-h-10 items-center gap-3 border-b border-line-soft py-1.5 last:border-b-0">
      <label className="flex min-w-0 flex-1 items-center gap-3">
        <input type="checkbox" checked={c?.on ?? false} onChange={(e) => onChange({ on: e.target.checked })} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] text-ink">
            {b.name} · {p.name}
            {p.email && <span className="text-muted"> · {p.email}</span>}
          </span>
          <span className="block text-[12px] text-muted">
            {count(p.counts.passwords, "password")} · {count(p.counts.cookies, "sign-in")} · {count(p.counts.bookmarks, "bookmark")} · {count(p.counts.history, "history entry", "history entries")}
          </span>
        </span>
      </label>
      <span className="text-[12px] text-muted">into</span>
      <select aria-label={`Import ${b.name} ${p.name} into`} value={c?.target ?? NEW} onChange={(e) => onChange({ target: e.target.value })} className="h-8 rounded-[7px] border border-line bg-surface px-2 text-[13px] text-ink">
        {profiles.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
        <option value={NEW}>New profile “{p.name}”</option>
      </select>
    </div>
  );
}

export function ImportPanel({ onClose }: { onClose: () => void }) {
  const api = bridge.browserImport;
  const profiles = useProfiles();
  const [browsers, setBrowsers] = useState<DetectedBrowser[] | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [kinds, setKinds] = useState<ImportKind[]>(KINDS.map((k) => k.kind));
  const [progress, setProgress] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const { name: brand } = useBrand();

  useEffect(() => {
    void api?.detect().then((list) => {
      setBrowsers(list);
      const next: Record<string, Choice> = {};
      for (const b of list) for (const p of b.profiles) next[keyOf(b, p)] = { on: total(p) > 0 && b === list[0], target: defaultTarget(p, profiles) };
      setChoices(next);
    });
    // Detect once when the panel opens; the profiles' defaults are worked out then.
  }, [api]);
  useEffect(() => api?.onProgress((p) => setProgress(`${nameOf(browsers, p.browser, p.profileDir)} · ${STEP[p.step]}`)), [api, browsers]);

  if (!api) return null;
  const set = (key: string, patch: Partial<Choice>) => setChoices((c) => ({ ...c, [key]: { ...c[key]!, ...patch } }));
  const chosen = (browsers ?? []).flatMap((b) => b.profiles.filter((p) => choices[keyOf(b, p)]?.on).map((p) => ({ b, p, c: choices[keyOf(b, p)]! })));
  const asksKeychain = kinds.includes("passwords") || kinds.includes("cookies");

  const run = async () => {
    setProgress("Starting…");
    const plan: ImportPlanItem[] = [];
    for (const [i, { b, p, c }] of chosen.entries()) {
      let target = c.target;
      if (target === NEW) target = (await createProfile({ name: p.name.slice(0, 40) || b.name, color: PROFILE_COLORS[(profiles.length + i) % PROFILE_COLORS.length]! })).id;
      plan.push({ browser: b.id, profileDir: p.dir, target, kinds });
    }
    setSummary(await api.run(plan));
    setProgress(null);
  };

  return (
    <Card className="mb-5 p-4">
      <div className="mb-3 flex items-center gap-3">
        <h3 className="flex-1 text-[14px] font-semibold text-ink">Import from another browser</h3>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {summary ? "Done" : "Cancel"}
        </Button>
      </div>
      {!browsers && <p className="text-[13px] text-muted">Looking for browsers…</p>}
      {browsers?.length === 0 && <p className="text-[13px] text-muted">No Chrome, Dia, Arc, Brave, Edge or Vivaldi profiles on this Mac.</p>}
      {summary ? (
        <ul className="space-y-2 text-[13px]">
          {summary.items.map((s) => (
            <li key={`${s.browser}/${s.profileDir}`}>
              <span className="font-medium text-ink">{nameOf(browsers, s.browser, s.profileDir)}:</span> <span className="text-ink-2">{summaryLine(s)}</span>
              {s.errors.map((e) => (
                <p key={e} className="text-danger">
                  {e}
                </p>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        browsers &&
        browsers.length > 0 && (
          <>
            <div className="space-y-3">
              {browsers.map((b) => (
                <div key={b.id}>
                  <p className="mb-1 text-[12px] font-semibold tracking-[0.02em] text-faint uppercase">{b.name}</p>
                  {b.profiles.map((p) => (
                    <ProfileRow key={keyOf(b, p)} browser={b} profile={p} choice={choices[keyOf(b, p)]} profiles={profiles} onChange={(patch) => set(keyOf(b, p), patch)} />
                  ))}
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {KINDS.map((k) => (
                <label key={k.kind} className="flex items-center gap-1.5 text-[13px] text-ink-2">
                  <input type="checkbox" checked={kinds.includes(k.kind)} onChange={(e) => setKinds((ks) => (e.target.checked ? [...ks, k.kind] : ks.filter((x) => x !== k.kind)))} />
                  {k.label}
                </label>
              ))}
            </div>
            {asksKeychain && (
              <p className="mt-3 text-[12px] leading-[18px] text-muted">
                macOS will ask for your Mac password so {brand} can read each browser's passwords and sign-ins. {brand} never stores it. Sign-ins mean you're signed in to the same sites here; Google may ask you to sign in again.
              </p>
            )}
            <div className="mt-4 flex items-center gap-3">
              <Button size="sm" variant="primary" disabled={!chosen.length || !kinds.length || progress !== null} loading={progress !== null} onClick={() => void run()}>
                Import
              </Button>
              {progress && <span className="text-[13px] text-muted">{progress}</span>}
            </div>
          </>
        )
      )}
    </Card>
  );
}
