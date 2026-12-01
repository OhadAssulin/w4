import { KeyRound, Laptop, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { listDevices, type DeviceInfo } from "@/core/matrix/profile";
import { startSelfVerification } from "@/core/matrix/verification-start";
import { refreshCrypto } from "@/core/session";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Card, Row, Section, StatusPill } from "./parts";

function lastSeen(ts: number | null): string {
  if (!ts) return "Last active: unknown";
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 2) return "Active now";
  if (mins < 60) return `Active ${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Active ${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `Last active ${new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

function RecoveryCard() {
  const crypto = useSession((s) => s.crypto);
  const set = useUi((s) => s.set);
  const ready = Boolean(crypto?.hasRecovery && crypto.accountHasCrossSigning);
  return (
    <Card>
      <Row
        icon={<KeyRound size={18} strokeWidth={1.6} />}
        label={
          <span className="flex items-center gap-2">
            Recovery key <StatusPill tone={ready ? "ok" : "warn"}>{ready ? "Set up" : "Not set up"}</StatusPill>
          </span>
        }
        description={
          ready
            ? "Unlocks your encrypted history if you sign in on a new device or lose this one."
            : "Without it, you could lose access to your messages if this device is lost."
        }
      >
        <Button size="sm" variant={ready ? "secondary" : "primary"} onClick={() => set({ modal: { type: "recovery-key" } })}>
          {ready ? "Replace key" : "Set up"}
        </Button>
      </Row>
      <Row
        icon={<ShieldCheck size={18} strokeWidth={1.6} />}
        label={
          <span className="flex items-center gap-2">
            Key backup <StatusPill tone={crypto?.backupActive ? "ok" : "muted"}>{crypto?.backupActive ? "On" : "Off"}</StatusPill>
          </span>
        }
        description="Message keys are backed up end-to-end encrypted, protected by your recovery key."
      />
    </Card>
  );
}

function ThisDevice() {
  const deviceId = useSession((s) => s.deviceId) ?? "";
  const verified = useSession((s) => Boolean(s.crypto?.deviceVerified));
  return (
    <Card>
      <Row
        icon={<Laptop size={18} strokeWidth={1.6} />}
        label={
          <span className="flex items-center gap-2">
            This device <StatusPill tone={verified ? "ok" : "warn"}>{verified ? "Verified" : "Not verified"}</StatusPill>
          </span>
        }
        description={<span className="selectable font-mono text-[12px]">{deviceId}</span>}
      >
        {!verified && (
          <Button size="sm" variant="primary" onClick={() => void startSelfVerification()}>
            Verify
          </Button>
        )}
      </Row>
    </Card>
  );
}

function OtherDevices() {
  const [devices, setDevices] = useState<DeviceInfo[] | null>(null);
  const [error, setError] = useState(false);
  const set = useUi((s) => s.set);
  const verification = useSession((s) => s.verification.step);
  const load = useCallback(() => {
    setError(false);
    listDevices()
      .then((d) => setDevices(d.filter((x) => !x.current)))
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (verification === "done") {
      load();
      void refreshCrypto();
    }
  }, [verification, load]);
  return (
    <Section
      title="Other devices"
      description="Signing out other devices needs re-authentication and is coming soon."
      action={
        <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={load}>
          Refresh
        </Button>
      }
    >
      <Card>
        {error && <Row label="Couldn't load your devices" description="Check your connection and refresh." />}
        {!error && devices === null && (
          <div className="space-y-3 px-4 py-4" aria-label="Loading devices">
            <div className="skeleton h-4 w-48" />
            <div className="skeleton h-3 w-32" />
          </div>
        )}
        {devices?.length === 0 && <Row label="No other devices" description="You're only signed in here." />}
        {devices?.map((d) => (
          <Row
            key={d.deviceId}
            icon={<Laptop size={18} strokeWidth={1.6} />}
            label={
              <span className="flex items-center gap-2">
                {d.name} <StatusPill tone={d.verified ? "ok" : "muted"}>{d.verified ? "Verified" : "Unverified"}</StatusPill>
              </span>
            }
            description={`${lastSeen(d.lastSeen)} · ${d.deviceId}`}
          >
            {!d.verified && (
              <Button size="sm" onClick={() => set({ modal: { type: "verify-device", deviceId: d.deviceId } })}>
                Verify
              </Button>
            )}
          </Row>
        ))}
      </Card>
    </Section>
  );
}

export function SecurityTab() {
  useEffect(() => {
    void refreshCrypto();
  }, []);
  return (
    <>
      <Section title="Encryption" description="Every conversation is end-to-end encrypted. Only devices you trust can read it.">
        <RecoveryCard />
      </Section>
      <Section title="This device">
        <ThisDevice />
      </Section>
      <OtherDevices />
    </>
  );
}
