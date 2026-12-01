import { ArrowRight, Code, Copy } from "lucide-react";
import { Button } from "@/components/common/Button";
import { config } from "@/core/config";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Card, Row, Section } from "./parts";

function CopyValue({ value }: { value: string }) {
  const toast = useUi((s) => s.toast);
  return (
    <span className="flex items-center gap-1.5">
      <span className="selectable max-w-[280px] truncate font-mono text-[12px] text-ink-2">{value}</span>
      <Button size="sm" variant="ghost" aria-label="Copy" onClick={() => void navigator.clipboard.writeText(value).then(() => toast("Copied"))}>
        <Copy size={13} />
      </Button>
    </span>
  );
}

export function DeveloperTab() {
  const userId = useSession((s) => s.userId) ?? "";
  const deviceId = useSession((s) => s.deviceId) ?? "";
  const go = useUi((s) => s.go);
  return (
    <>
      <Section title="Build an agent" description="Connect your own agent with a webhook, the Agent SDK or an MCP client.">
        <Card>
          <Row icon={<Code size={18} strokeWidth={1.6} />} label="Developer tools" description="Register an agent, get credentials and a quickstart in under a minute.">
            <Button size="sm" variant="soft" trailing={<ArrowRight size={14} />} onClick={() => go({ type: "store", tab: "developer" })}>
              Open
            </Button>
          </Row>
        </Card>
      </Section>
      <Section title="Environment">
        <Card>
          <Row label="API">
            <CopyValue value={config.apiUrl} />
          </Row>
          <Row label="Homeserver">
            <CopyValue value={config.homeserverUrl} />
          </Row>
          <Row label="User ID">
            <CopyValue value={userId} />
          </Row>
          <Row label="Device ID">
            <CopyValue value={deviceId} />
          </Row>
          <Row label="App version" description={`${config.platform}${config.dev ? " · development build" : ""}`}>
            <span className="font-mono text-[12px] text-ink-2">{config.appVersion}</span>
          </Row>
        </Card>
      </Section>
    </>
  );
}
