// The side panel's one menu (instead of a row of buttons, so the tabs get the
// room): what you can do with the app showing, the conversation's other apps
// to bring here, and hiding the panel. With a single app there's no tab bar:
// the menu's button floats at the app's top right.
import { Bookmark, Ellipsis, MessageCircle, PanelRightClose, Play, X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { useComposerBus } from "@/components/conversation/composer-bus";
import { revealInTimeline } from "@/components/conversation/reveal";
import type { AppItem, MessageItem } from "@/core/types";
import { useUi } from "@/stores/ui";
import { isPhone } from "@/hooks/usePhone";
import { appTabItem, useInSidebar } from "@/components/sidebar/app-tab-actions";
import { useSavedApps } from "./saved-apps";
import { changedMenuItems } from "./AppChanged";

interface Props {
  roomId: string;
  /** The app showing. */
  item: AppItem;
  tabs: AppItem[];
  /** Every app in the conversation. */
  apps: AppItem[];
  fullscreen: boolean;
  /** Over the app (a single one, no tab bar) rather than at the end of the tab bar. */
  floating?: boolean;
}

function items({ roomId, item, tabs, apps, fullscreen }: Props, saved: boolean, inSidebar: boolean): MenuItem[] {
  const ui = useUi.getState();
  const card = item.card;
  const open = new Set(tabs.map((t) => t.id));
  const actions: MenuItem[] = [
    {
      label: "Show in the conversation",
      icon: <PanelRightClose size={15} />,
      onSelect: () => {
        ui.moveAppInline(roomId, item.id);
        revealInTimeline(roomId, item.id);
      },
    },
    { label: "Run again", icon: <Play size={15} />, onSelect: () => window.dispatchEvent(new CustomEvent("w4:reload-app", { detail: item.id })) },
    {
      label: saved ? "Remove from library" : "Save to library",
      icon: <Bookmark size={15} fill={saved ? "currentColor" : "none"} />,
      onSelect: () => {
        const on = useSavedApps.getState().toggle({ roomId, appEventId: item.id, title: card.title, icon: card.icon });
        ui.toast(on ? `Saved to your library — find it with ${isPhone() ? "Search" : "⌘K"}` : "Removed from your library");
      },
    },
    appTabItem(roomId, item, inSidebar),
    {
      label: "Comment in chat",
      icon: <MessageCircle size={15} />,
      onSelect: () => {
        const asMessage = { ...item, kind: "message", body: card.title, html: null } as unknown as MessageItem;
        useComposerBus.getState().replyTo(roomId, asMessage);
        // Beside the app (on a phone, under it).
        if (fullscreen) ui.setLayout(roomId, "split");
      },
    },
  ];
  // The conversation's apps, to bring one here (✓: open as a tab), when there's more than this one.
  const others: MenuItem[] =
    apps.length > 1
      ? apps.map((a, i) => ({
          label: a.card.title,
          icon: <NamedIcon name={a.card.icon} size={15} />,
          checked: open.has(a.id),
          divider: i === 0,
          onSelect: () => ui.openAppIn(roomId, a.id),
        }))
      : [];
  const hide: MenuItem = { label: isPhone() ? "Hide the app" : "Hide the side panel", icon: <X size={15} />, divider: true, onSelect: () => ui.setLayout(roomId, "chat") };
  return [...actions, ...changedMenuItems(roomId, item), ...others, hide];
}

export function AppMenu(props: Props) {
  const saved = useSavedApps((s) => s.apps.some((a) => a.appEventId === props.item.id));
  const inSidebar = useInSidebar(props.item.id);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const floating = props.floating
    ? "h-7! w-7! border border-line-soft bg-surface/90 shadow-[0_4px_14px_rgba(25,20,45,0.12)] backdrop-blur hover:bg-surface"
    : "";
  return (
    <>
      <IconButton
        label="App menu"
        data-app-menu={props.floating ? "floating" : "bar"}
        aria-haspopup="menu"
        aria-expanded={anchor ? true : undefined}
        active={Boolean(anchor)}
        className={floating}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      >
        <Ellipsis size={props.floating ? 16 : 18} strokeWidth={1.8} />
      </IconButton>
      {anchor && <Menu anchor={anchor} align="end" width={260} onClose={() => setAnchor(null)} items={items(props, saved, inSidebar)} />}
    </>
  );
}
