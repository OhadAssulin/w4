// Settings → Passwords: the logins W4 keeps for you (on this Mac, encrypted
// with a key in your keychain), the sites you said never to save, import from
// another browser, and export. Passwords stay in the main process: this list
// has sites and usernames; "Show" and "Copy" ask for Touch ID.
import { bridge, config } from "@/core/config";
import { isPhonePlatform } from "../../../../shared/platform";
import { ChevronDown, Download, KeyRound, Plus, Search, Upload, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { passwords, refreshPasswords, startPasswords, usePasswords } from "@/core/passwords";
import { useActiveProfile, useProfiles } from "@/core/profiles";
import { useUi } from "@/stores/ui";
import { Card, Section } from "./parts";
import { ImportPanel } from "./passwords/ImportPanel";
import { LoginDetail } from "./passwords/LoginDetail";
import type { PasswordLogin } from "../../../../shared/passwords";
import { useBrand } from "@/core/brand";

function AddLogin({ onDone }: { onDone: () => void }) {
  const active = useActiveProfile();
  const [site, setSite] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    const res = await passwords!.add({ profile: active.id, site, username, password });
    if (!res.ok) return setError(res.error);
    useUi.getState().toast("Password saved", "success");
    onDone();
  };
  return (
    <Card className="mb-5 space-y-3 p-4">
      <TextField label="Website" aria-label="Website" placeholder="github.com" value={site} onChange={(e) => setSite(e.target.value)} autoFocus />
      <TextField label="Username" aria-label="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <TextField label="Password" aria-label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
      <div className="flex gap-2">
        <Button size="sm" variant="primary" disabled={!site.trim() || !password} onClick={() => void add()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}

function Tile({ host }: { host: string }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-lavender text-[14px] font-semibold text-accent-icon uppercase" aria-hidden="true">
      {host.replace(/^www\./, "").charAt(0) || "?"}
    </span>
  );
}

function NeverSaved({ profile }: { profile: string }) {
  const all = usePasswords((s) => s.state.never);
  const never = useMemo(() => all.filter((x) => profile === "all" || x.profile === profile), [all, profile]);
  const { name: brand } = useBrand();
  if (!never.length) return null;
  return (
    <Section title="Never saved" description={`${brand} won't offer to save passwords on these sites.`}>
      <Card>
        {never.map((x) => (
          <div key={x.id} className="flex min-h-11 items-center gap-3 border-b border-line-soft px-4 last:border-b-0">
            <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{x.host}</span>
            <Button size="sm" variant="ghost" icon={<X size={14} />} aria-label={`Remove ${x.host}`} onClick={() => void passwords?.removeNever(x.id)} />
          </div>
        ))}
      </Card>
    </Section>
  );
}

function LoginList({ logins, total, showProfile, profileName }: { logins: PasswordLogin[]; total: number; showProfile: boolean; profileName: (id: string) => string }) {
  const [open, setOpen] = useState<string | null>(null);
  const { name: brand } = useBrand();
  return (
    <Card>
      {logins.length === 0 && (
        <div className="flex items-center gap-3 px-4 py-6 text-[14px] text-muted">
          <KeyRound size={18} strokeWidth={1.6} className="text-accent-icon" />
          {total ? "No passwords match." : `No passwords yet. ${brand} offers to save them when you sign in, or import them from Chrome, Dia or Arc.`}
        </div>
      )}
      {logins.map((l) => (
        <div key={l.id} className="border-b border-line-soft last:border-b-0">
          <button type="button" onClick={() => setOpen(open === l.id ? null : l.id)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-hover">
            <Tile host={l.host} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-ink">{l.host}</span>
              <span className="block truncate text-[13px] text-muted">
                {l.username || "No username"}
                {showProfile && ` · ${profileName(l.profile)}`}
              </span>
            </span>
            <ChevronDown size={16} className={`shrink-0 text-faint transition-transform ${open === l.id ? "rotate-180" : ""}`} />
          </button>
          {open === l.id && (
            <div className="px-4 pt-1 pb-4 pl-[60px]">
              <LoginDetail login={l} />
            </div>
          )}
        </div>
      ))}
    </Card>
  );
}

export function PasswordsTab() {
  const { state, loaded } = usePasswords();
  const profiles = useProfiles();
  const [query, setQuery] = useState("");
  const [profile, setProfile] = useState("all");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  useEffect(() => {
    startPasswords();
    void refreshPasswords();
  }, []);
  // Came here from "Bring your passwords…" on the start page.
  const requested = usePasswords((s) => s.importRequested);
  useEffect(() => {
    if (!requested) return;
    setImporting(true);
    usePasswords.setState({ importRequested: false });
  }, [requested]);
  const logins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.logins
      .filter((l) => profile === "all" || l.profile === profile)
      .filter((l) => !q || l.host.toLowerCase().includes(q) || l.username.toLowerCase().includes(q) || l.origins.some((o) => o.toLowerCase().includes(q)))
      .sort((a, b) => a.host.localeCompare(b.host) || a.username.localeCompare(b.username));
  }, [state.logins, query, profile]);
  const { name: brand } = useBrand();

  if (!passwords) return <p className="text-[14px] text-muted">{brand} Passwords isn't available on this device yet.</p>;
  const phone = isPhonePlatform(config.platform);
  if (loaded && !state.available) return <p className="text-[14px] text-muted">{brand} Passwords needs you signed in, and this {phone ? "phone" : "Mac"}'s keychain.</p>;
  const profileName = (id: string) => profiles.find((p) => p.id === id)?.name ?? id;
  return (
    <>
      <Section
        title={`${brand} Passwords`}
        description={`Kept on this ${phone ? "phone" : "Mac"}, encrypted with a key in ${phone ? "its" : "your"} keychain. ${brand} offers them when you sign in to a website, and offers to save new ones.`}
        action={
          <div className="flex gap-2">
            <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>
              Add
            </Button>
            {/* Importing reads other browsers' profiles on a Mac. */}
            {bridge.browserImport && (
              <Button size="sm" icon={<Download size={14} />} onClick={() => setImporting(true)}>
                Import…
              </Button>
            )}
          </div>
        }
      >
        {importing && bridge.browserImport && <ImportPanel onClose={() => setImporting(false)} />}
        {adding && <AddLogin onDone={() => setAdding(false)} />}
        <div className="mb-3 flex items-center gap-2">
          <TextField className="flex-1" prefix={<Search size={15} />} placeholder="Search passwords" aria-label="Search passwords" value={query} onChange={(e) => setQuery(e.target.value)} />
          {profiles.length > 1 && (
            <select aria-label="Show profile" value={profile} onChange={(e) => setProfile(e.target.value)} className="h-11 rounded-[9px] border border-line bg-surface px-3 text-[14px] text-ink">
              <option value="all">All profiles</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <LoginList logins={logins} total={state.logins.length} showProfile={profile === "all" && profiles.length > 1} profileName={profileName} />
      </Section>
      <NeverSaved profile={profile} />
      <Section title="Export" description={`All your ${brand} passwords as a CSV file (Chrome's columns), for another password manager. Anyone with the file can read them.`}>
        <Button
          size="sm"
          icon={<Upload size={14} />}
          disabled={!state.logins.length}
          onClick={() =>
            void passwords!.exportCsv().then((r) => r.ok ? useUi.getState().toast("Passwords exported", "success") : r.error && useUi.getState().toast(r.error, "error"))
          }
        >
          Export passwords…
        </Button>
      </Section>
    </>
  );
}
