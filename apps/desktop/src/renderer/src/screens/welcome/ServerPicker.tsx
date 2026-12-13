import { Server } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { bridge, config } from "@/core/config";
import { isPhonePlatform } from "../../../../shared/platform";
import { normalizeServerUrl, serverLabel } from "../../../../shared/server-url";
import { useBrand } from "@/core/brand";

/** "Server: this Mac · Change" — point the app at someone else's W4 server. */
export function ServerPicker() {
  const current = config.serverUrl;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(current ? serverLabel(current) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restartNote, setRestartNote] = useState(false);
  const { name: brand } = useBrand();

  const apply = async (url: string | null) => {
    setBusy(true);
    setError(null);
    const result = await bridge.setServer(url);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    if (result.restart === "manual") setRestartNote(true);
  };

  if (restartNote) {
    return <p className="mt-4 text-[12px] text-ink-2">Saved. Restart the app to connect to the new server.</p>;
  }

  if (!editing) {
    return (
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-faint">
        <Server size={12} />
        Server: <span className="text-ink-2">{current ? serverLabel(current) : isPhonePlatform(config.platform) ? serverLabel(config.apiUrl) : "this computer"}</span>
        <button type="button" onClick={() => setEditing(true)} className="ml-1 font-medium text-accent-link hover:underline">
          Change
        </button>
      </p>
    );
  }

  const preview = normalizeServerUrl(value);
  return (
    <form
      className="mt-5 max-w-[372px] rounded-[10px] border border-line bg-bg p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (preview) void apply(preview);
      }}
    >
      <p className="text-[13px] font-medium text-ink">Connect to a {brand} server</p>
      <p className="mt-1 text-[12px] leading-[18px] text-muted">
        Ask the person hosting it for the address, like 192.168.1.20 or w4.example.com. You'll sign in again there.
      </p>
      <TextField
        className="mt-3"
        autoFocus
        placeholder="192.168.1.20"
        aria-label="Server address"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        error={error}
      />
      {preview && preview !== value.trim() && <p className="mt-1.5 text-[11px] text-faint">Connects to {preview}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" variant="cta" size="sm" disabled={!preview} loading={busy}>
          Connect
        </Button>
        {current && (
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void apply(null)}>
            {isPhonePlatform(config.platform) ? "Use the default server" : "Use this computer"}
          </Button>
        )}
        <button type="button" onClick={() => setEditing(false)} className="px-2 text-[13px] text-muted hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}
