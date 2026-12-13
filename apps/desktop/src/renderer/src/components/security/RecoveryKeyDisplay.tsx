import { Check, Copy, Download } from "lucide-react";
import { bridge } from "@/core/config";
import { Button } from "@/components/common/Button";
import { useUi } from "@/stores/ui";
import { brandName } from "@/core/brand";

interface Props {
  recoveryKey: string;
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
}

/** "web4-recovery-key.txt" for W4, "acme-recovery-key.txt" for Acme. */
const fileName = (name: string) => `${name === "W4" ? "web4" : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "my"}-recovery-key.txt`;

function download(key: string): void {
  const name = brandName();
  const text = [
    `${name} recovery key`,
    "",
    key,
    "",
    "This key unlocks your end-to-end encrypted messages on a new device.",
    `Keep it somewhere safe and private. ${name} can't recover it for you.`,
    `Saved ${new Date().toLocaleString()}`,
  ].join("\n");
  const data = new Blob([text], { type: "text/plain" });
  // A phone: the share sheet (Save to Files, Downloads…), since a web view has no downloads.
  if (bridge.saveFile) return void bridge.saveFile({ name: fileName(name), data });
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName(name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The recovery key in groups of four, with copy / save and an "I saved it" confirmation. */
export function RecoveryKeyDisplay({ recoveryKey, saved, onSavedChange }: Props) {
  const groups = recoveryKey.split(/\s+/).filter(Boolean);
  const toast = useUi((s) => s.toast);
  const copy = () =>
    void navigator.clipboard
      .writeText(recoveryKey)
      .then(() => toast("Recovery key copied"))
      .catch(() => toast("Couldn't copy. Select the key and copy it manually.", "error"));
  return (
    <div>
      <div
        className="selectable grid grid-cols-4 gap-x-3 gap-y-2.5 rounded-[12px] border border-lavender-line bg-lavender-card px-5 py-4 font-mono text-[16px] tracking-[0.06em] text-ink"
        aria-label="Recovery key"
      >
        {groups.map((g, i) => (
          <span key={`${g}-${i}`} className="text-center">
            {g}
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" icon={<Copy size={14} />} onClick={copy}>
          Copy
        </Button>
        <Button size="sm" icon={<Download size={14} />} onClick={() => download(recoveryKey)}>
          Save as file
        </Button>
      </div>
      <label className="mt-5 flex cursor-pointer items-start gap-3 text-[14px] leading-[20px] text-ink-2">
        <span
          className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors ${
            saved ? "border-accent bg-accent text-white" : "border-line bg-surface"
          }`}
        >
          {saved && <Check size={13} strokeWidth={2.5} />}
        </span>
        <input type="checkbox" className="sr-only" checked={saved} onChange={(e) => onSavedChange(e.target.checked)} />I saved my recovery key
        somewhere safe — like a password manager.
      </label>
    </div>
  );
}
