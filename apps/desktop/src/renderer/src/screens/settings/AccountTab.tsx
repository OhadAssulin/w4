import { AtSign, Copy, Mail, Smartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Toggle } from "@/components/common/Fields";
import { api, errorMessage } from "@/core/api";
import { refreshMe } from "@/core/session";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Card, OfflineNote, Row, Section } from "./parts";
import { useBrand } from "@/core/brand";

export function AccountTab() {
  const me = useSession((s) => s.me);
  const userId = useSession((s) => s.userId) ?? "";
  const [busy, setBusy] = useState(false);
  const toast = useUi((s) => s.toast);
  const { name: brand } = useBrand();
  const setDiscoverable = async (value: boolean) => {
    setBusy(true);
    try {
      await api.updateMe({ discoverable: value });
      await refreshMe();
      toast(value ? "People with your contact details can find you" : "You're hidden from contact search");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {!me && <OfflineNote />}
      <Section title="Sign-in" description={`${brand} signs you in with one-time codes — there's no password to remember or leak.`}>
        <Card>
          <Row icon={<Mail size={18} strokeWidth={1.6} />} label="Email" description={me?.email ?? "Not added"} />
          <Row icon={<Smartphone size={18} strokeWidth={1.6} />} label="Phone" description={me?.phone ?? "Not added"} />
          <Row icon={<AtSign size={18} strokeWidth={1.6} />} label={`${brand} ID`} description={<span className="selectable font-mono text-[12px]">{userId}</span>}>
            <Button size="sm" variant="ghost" icon={<Copy size={14} />} onClick={() => void navigator.clipboard.writeText(userId).then(() => toast("Copied"))}>
              Copy
            </Button>
          </Row>
        </Card>
      </Section>
      <Section title="Discoverability" description={`Contacts are matched with salted hashes — ${brand} never stores your address book.`}>
        <Card>
          <Row label="Let people find me by email or phone" description="Friends who have your email or number in their contacts can find and add you.">
            <Toggle label="Discoverable" checked={Boolean(me?.discoverable)} disabled={!me || busy} onChange={(v) => void setDiscoverable(v)} />
          </Row>
        </Card>
      </Section>
    </>
  );
}
