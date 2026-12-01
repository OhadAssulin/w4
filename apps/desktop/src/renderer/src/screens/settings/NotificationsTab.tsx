import { useState } from "react";
import { Toggle } from "@/components/common/Fields";
import { bridge } from "@/core/config";
import { badgeEnabled, notificationsEnabled, setBadgeEnabled, setNotificationsEnabled } from "@/core/preferences";
import { Card, Row, Section } from "./parts";

export function NotificationsTab() {
  const [notify, setNotify] = useState(notificationsEnabled);
  const [badge, setBadge] = useState(badgeEnabled);
  return (
    <Section title="Notifications" description="These settings apply to this device only.">
      <Card>
        <Row label="Desktop notifications" description="Show a notification when a message arrives while you're in another conversation or app.">
          <Toggle
            label="Desktop notifications"
            checked={notify}
            onChange={(v) => {
              setNotify(v);
              setNotificationsEnabled(v);
            }}
          />
        </Row>
        <Row label="Unread badge" description={`Show the unread count on the ${bridge.config.platform === "darwin" ? "Dock" : "taskbar"} icon.`}>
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
      </Card>
      <p className="mt-3 text-[13px] leading-[19px] text-muted">
        Notification previews are decrypted on this device. Web4's servers never see your message text.
      </p>
    </Section>
  );
}
