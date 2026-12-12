import { AtSign, Bot, MessageCircle, Phone, ShieldCheck, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { Segmented, Toggle } from "@/components/common/Fields";
import { bridge } from "@/core/config";
import { isPhonePlatform } from "../../../../shared/platform";
import { testNotification } from "@/core/matrix/notify";
import { badgeEnabled, setBadgeEnabled, usePreferences, type GroupScope, type PreviewStyle } from "@/core/preferences";
import { useRooms } from "@/stores/rooms";
import { MutedList, NotificationPreview, PauseControls } from "./NotificationParts";
import { Card, Row, Section } from "./parts";

const PREVIEWS: { value: PreviewStyle; label: string }[] = [
  { value: "full", label: "Message" },
  { value: "sender", label: "Sender only" },
  { value: "none", label: "Nothing" },
];
const GROUPS: { value: GroupScope; label: string }[] = [
  { value: "all", label: "All" },
  { value: "mentions", label: "Mentions" },
  { value: "off", label: "Off" },
];

function GeneralCard() {
  const { notify, setNotify } = usePreferences();
  const off = !notify.enabled;
  return (
    <Card>
      <Row label="Desktop notifications" description="Show a notification when a message arrives while you're in another conversation or app.">
        <Toggle label="Desktop notifications" checked={notify.enabled} onChange={(enabled) => setNotify({ enabled, pausedUntil: null })} />
      </Row>
      <div className={off ? "pointer-events-none opacity-50" : ""} aria-disabled={off}>
        <Row label="Pause notifications" description="Take a break. Approval requests still come through when you're back.">
          <PauseControls />
        </Row>
        <Row label="Sound" description="Play the system sound with each notification.">
          <Toggle label="Notification sound" checked={notify.sound} onChange={(sound) => setNotify({ sound })} disabled={off} />
        </Row>
        <Row label="Show previews" description="What a notification reveals on your screen.">
          <Segmented value={notify.preview} options={PREVIEWS} onChange={(preview) => setNotify({ preview })} />
        </Row>
        <div className="flex justify-end border-t border-line-soft px-4 py-3.5">
          <NotificationPreview prefs={notify} />
        </div>
      </div>
    </Card>
  );
}

function KindsCard() {
  const { notify, setNotify } = usePreferences();
  const off = !notify.enabled;
  return (
    <Card className={off ? "pointer-events-none opacity-50" : ""}>
      <Row icon={<MessageCircle size={17} />} label="Direct messages" description="One-to-one chats with people.">
        <Toggle label="Direct messages" checked={notify.direct} onChange={(direct) => setNotify({ direct })} disabled={off} />
      </Row>
      <Row icon={<Users size={17} />} label="Group conversations" description={<>Every message, or only when someone mentions you <AtSign size={11} className="inline align-[-1px]" />.</>}>
        <Segmented value={notify.groups} options={GROUPS} onChange={(groups) => setNotify({ groups })} />
      </Row>
      <Row icon={<Bot size={17} />} label="Agents" description="Replies and updates from agents in your private chats with them.">
        <Toggle label="Agents" checked={notify.agents} onChange={(agents) => setNotify({ agents })} disabled={off} />
      </Row>
      <Row icon={<ShieldCheck size={17} />} label="Approval requests" description="Purchases and access agents ask you to approve. These come through even in muted conversations.">
        <Toggle label="Approval requests" checked={notify.approvals} onChange={(approvals) => setNotify({ approvals })} disabled={off} />
      </Row>
      <Row icon={<Phone size={17} />} label="Calls" description="Someone starts a call while you're away from W4.">
        <Toggle label="Calls" checked={notify.calls} onChange={(calls) => setNotify({ calls })} disabled={off} />
      </Row>
    </Card>
  );
}

/** Where to allow W4's notifications, per system. */
const ALLOW_IN: Record<string, string> = {
  darwin: "Nothing showing up? Allow W4 in System Settings → Notifications.",
  ios: "Nothing showing up? Allow W4 in Settings → Notifications.",
  android: "Nothing showing up? Allow W4 in Settings → Apps → W4 → Notifications.",
};

/** macOS: W4 stays in the menu bar after you quit it, for the server's notifications (main/push). */
function KeepNotifyingRow() {
  const { notify, setNotify } = usePreferences();
  return (
    <Row
      label="Keep notifying me after I quit W4"
      description="W4 stays in the menu bar and shows notifications sent by the server. Your messages stay encrypted, so these say who wrote, not what."
    >
      <Toggle label="Keep notifying me after I quit W4" checked={notify.keepNotifying} onChange={(keepNotifying) => setNotify({ keepNotifying })} disabled={!notify.enabled} />
    </Row>
  );
}

function DeviceCard() {
  const [badge, setBadge] = useState(badgeEnabled);
  const enabled = usePreferences((s) => s.notify.enabled);
  const platform = bridge.config.platform;
  const where = platform === "darwin" ? "Dock" : isPhonePlatform(platform) ? "app" : "taskbar";
  return (
    <Card>
      <Row label="Unread badge" description={`Show the unread count on the ${where} icon.`}>
        <Toggle
          label="Unread badge"
          checked={badge}
          onChange={(v) => {
            setBadge(v);
            setBadgeEnabled(v);
            if (!v) bridge.setBadge(0);
          }}
        />
      </Row>
      {platform === "darwin" && <KeepNotifyingRow />}
      <Row
        label="Test"
        description={ALLOW_IN[platform] ?? "Nothing showing up? Check that your system allows notifications from W4."}
      >
        <Button size="sm" variant="secondary" disabled={!enabled} onClick={testNotification}>
          Send a test notification
        </Button>
      </Row>
    </Card>
  );
}

export function NotificationsTab() {
  const rooms = useRooms((s) => s.rooms);
  const muted = useMemo(() => Object.values(rooms).filter((r) => r.muted && r.membership === "join"), [rooms]);
  return (
    <>
      <Section title="Notifications" description="These choices apply to this device only.">
        <GeneralCard />
      </Section>
      <Section title="Notify me about">
        <KindsCard />
      </Section>
      <Section title="Muted conversations" description="Muting applies on all your devices.">
        <MutedList rooms={muted} />
      </Section>
      <Section title="This device">
        <DeviceCard />
      </Section>
      <p className="mt-3 text-[13px] leading-[19px] text-muted">
        Notification previews are decrypted on this device. W4's servers never see your message text.
      </p>
    </>
  );
}
