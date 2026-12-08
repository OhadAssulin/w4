// One saved login, opened in Settings → Passwords: copy the username or the
// password (the copy happens in the main process), show the password (Touch ID
// first), edit it, move it to another profile, or delete it.
import { config } from "@/core/config";
import { isPhonePlatform } from "../../../../../shared/platform";
import { Copy, Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { passwords } from "@/core/passwords";
import { useProfiles } from "@/core/profiles";
import { useUi } from "@/stores/ui";
import type { PasswordLogin } from "../../../../../shared/passwords";

const BROWSERS: Record<string, string> = { chrome: "Chrome", dia: "Dia", arc: "Arc", brave: "Brave", edge: "Edge", chromium: "Chromium", vivaldi: "Vivaldi" };

/** "chrome:Profile 1" → "Chrome (Profile 1)". */
export function sourceLabel(source: string): string {
  const [browser = "", ...dir] = source.split(":");
  return `${BROWSERS[browser] ?? browser} (${dir.join(":")})`;
}

const toast = (text: string, tone: "info" | "error" | "success" = "info") => useUi.getState().toast(text, tone);

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <span className="w-[92px] shrink-0 text-[13px] text-muted">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[14px] text-ink">{children}</div>
    </div>
  );
}

function Editor({ login, secret, onDone }: { login: PasswordLogin; secret: { password: string; note: string } | null; onDone: () => void }) {
  const [username, setUsername] = useState(login.username);
  const [password, setPassword] = useState(secret?.password ?? "");
  const [sites, setSites] = useState(login.origins.join("\n"));
  const [note, setNote] = useState(secret?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const list = sites.split(/\s*\n\s*/).map((s) => s.trim()).filter(Boolean);
    const res = await passwords!.update(login.id, {
      username,
      ...(password ? { password } : {}),
      sites: list,
      ...(secret ? { note } : {}),
    });
    if (!res.ok) return setError(res.error);
    toast("Saved", "success");
    onDone();
  };
  return (
    <div className="space-y-3">
      <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <TextField
        label="Password"
        type="text"
        value={password}
        placeholder={secret ? "" : "Leave empty to keep it"}
        onChange={(e) => setPassword(e.target.value)}
        spellCheck={false}
      />
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Websites (one per line)</span>
        <textarea value={sites} onChange={(e) => setSites(e.target.value)} rows={2} className="w-full rounded-[9px] border border-line bg-surface px-3 py-2 text-[14px] text-ink outline-none focus:border-lavender-card-line" />
      </label>
      {secret && (
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Note</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="w-full rounded-[9px] border border-line bg-surface px-3 py-2 text-[14px] text-ink outline-none focus:border-lavender-card-line" />
        </label>
      )}
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="primary" onClick={() => void save()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function LoginDetail({ login }: { login: PasswordLogin }) {
  const profiles = useProfiles();
  const [secret, setSecret] = useState<{ password: string; note: string } | null>(null);
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!passwords) return null;
  const reveal = async () => {
    if (shown) return setShown(false);
    const s = secret ?? (await passwords!.reveal(login.id));
    if (!s) return toast(`Not shown: ${isPhonePlatform(config.platform) ? "it wasn't confirmed it's you" : "Touch ID wasn't confirmed"}.`, "error");
    setSecret(s);
    setShown(true);
  };
  const copy = async (what: "username" | "password") => {
    const ok = await passwords!.copy(login.id, what);
    toast(ok ? (what === "password" ? "Password copied. It's cleared from the clipboard in a minute." : "Username copied") : "Not copied", ok ? "success" : "error");
  };
  const remove = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    await passwords!.remove(login.id);
    toast("Password deleted");
  };
  if (editing) return <Editor login={login} secret={secret} onDone={() => setEditing(false)} />;
  return (
    <div className="space-y-1">
      <Line label="Username">
        <span className="selectable min-w-0 truncate">{login.username || <span className="text-faint">No username</span>}</span>
        {login.username && <Button size="sm" variant="ghost" icon={<Copy size={14} />} aria-label="Copy username" onClick={() => void copy("username")} />}
      </Line>
      <Line label="Password">
        <span className="selectable min-w-0 truncate font-mono text-[13px]">{shown && secret ? secret.password : "••••••••••••"}</span>
        <Button size="sm" variant="ghost" icon={shown ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => void reveal()}>
          {shown ? "Hide" : "Show"}
        </Button>
        <Button size="sm" variant="ghost" icon={<Copy size={14} />} onClick={() => void copy("password")}>
          Copy
        </Button>
      </Line>
      <Line label="Websites">
        <span className="min-w-0 truncate">{login.origins.join(", ")}</span>
      </Line>
      {shown && secret?.note && (
        <Line label="Note">
          <span className="selectable whitespace-pre-wrap">{secret.note}</span>
        </Line>
      )}
      {profiles.length > 1 && (
        <Line label="Profile">
          <select
            aria-label="Profile"
            value={login.profile}
            onChange={(e) => void passwords!.update(login.id, { profile: e.target.value })}
            className="h-8 rounded-[7px] border border-line bg-surface px-2 text-[13px] text-ink"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Line>
      )}
      {login.source && (
        <Line label="From">
          <span className="text-muted">{sourceLabel(login.source)}</span>
        </Line>
      )}
      <div className="flex gap-2 pt-2">
        <Button size="sm" icon={<Pencil size={14} />} onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button size="sm" variant={confirmDelete ? "danger" : "ghost"} icon={<Trash2 size={14} />} onClick={() => void remove()}>
          {confirmDelete ? "Delete it?" : "Delete"}
        </Button>
      </div>
    </div>
  );
}
