import { newTab, openSite } from "@/screens/oldweb/oldweb-store";
import { Bookmark, Earth, MessageCirclePlus, Settings, ShoppingBag, Sparkles, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/common/Avatar";
import { NamedIcon } from "@/components/common/Icon";
import { looksLikeUrl, rank } from "@/core/fuzzy";
import { ensureDm } from "@/core/matrix/rooms-admin";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";
import { useSavedApps } from "@/components/apps/saved-apps";
import { askGoToAgent, goToAgent } from "@/core/go-to-agent";
import { hiddenCommands } from "./hidden-commands";
import { displayName } from "@/core/contacts";
import { myNameForMxid } from "@/core/agents";

export interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run: () => void;
}

const ui = () => useUi.getState();

function openDm(userId: string): void {
  void ensureDm(userId)
    .then(({ roomId }) => ui().go({ type: "room", roomId }))
    .catch(() => ui().toast("Couldn't open that conversation", "error"));
}

/** Keeps each group together (ranking can interleave them), groups in first-seen order. */
function byGroup(items: PaletteItem[]): PaletteItem[] {
  const order = [...new Set(items.map((i) => i.group))];
  return [...items].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

function actions(q: string): PaletteItem[] {
  const list: PaletteItem[] = [];
  if (q && looksLikeUrl(q)) {
    list.push({ id: "open-url", group: "Actions", label: `Open ${q}`, hint: "Old Web", icon: <Earth size={16} />, run: () => openSite(q) });
  }
  const agent = goToAgent();
  if (q && agent) list.push({ id: "ask", group: "Actions", label: `Ask ${myNameForMxid(agent.mxid, agent.name)}: ${q}`, icon: <Sparkles size={16} />, run: () => void askGoToAgent(q) });
  const { conversation, more } = hiddenCommands();
  const fixed: PaletteItem[] = [
    ...conversation,
    { id: "new", group: "Actions", label: "New conversation", hint: "⌘N", icon: <MessageCirclePlus size={16} />, run: () => ui().set({ modal: { type: "new-conversation" } }) },
    { id: "web", group: "Actions", label: "Open website…", icon: <Earth size={16} />, run: () => newTab() },
    { id: "store", group: "Actions", label: "Open Agent Store", icon: <ShoppingBag size={16} />, run: () => ui().go({ type: "store" }) },
    { id: "people", group: "Actions", label: "People & friend requests", icon: <Users size={16} />, run: () => ui().go({ type: "people" }) },
    { id: "settings", group: "Actions", label: "Settings", hint: "⌘,", icon: <Settings size={16} />, run: () => ui().go({ type: "settings" }) },
    ...more,
  ];
  return [...list, ...byGroup(q ? rank(fixed, q, (a) => a.label, 5) : fixed)];
}

export function paletteItems(q: string): PaletteItem[] {
  const rooms = Object.values(useRooms.getState().rooms).filter((r) => r.membership === "join");
  const roomItems = rank(q ? rooms : [...rooms].sort((a, b) => b.lastTs - a.lastTs), q, (r) => r.name, q ? 6 : 5).map<PaletteItem>((r) => ({
    id: `room:${r.roomId}`,
    group: "Conversations",
    label: r.name,
    hint: r.preview,
    icon: <NamedIcon name={r.icon} size={16} className="text-accent-icon" />,
    run: () => ui().go({ type: "room", roomId: r.roomId }),
  }));
  if (!q) return [...roomItems, ...actions(q)];
  const friends = rank(useSocial.getState().friends, q, (f) => `${displayName(f.profile.userId, f.profile.displayName)} ${f.profile.displayName} ${f.profile.handle ?? ""}`, 4).map<PaletteItem>((f) => ({
    id: `person:${f.profile.userId}`,
    group: "People",
    label: displayName(f.profile.userId, f.profile.displayName),
    hint: f.profile.handle ? `@${f.profile.handle}` : undefined,
    icon: <Avatar userId={f.profile.userId} name={f.profile.displayName} url={f.profile.avatarUrl} size={18} />,
    run: () => openDm(f.profile.userId),
  }));
  const catalog = useAgents.getState().catalog;
  const byName = rank(catalog, q, (a) => a.name, 4);
  const byTagline = q.length >= 3 ? catalog.filter((a) => !byName.includes(a) && a.tagline.toLowerCase().includes(q.toLowerCase())) : [];
  const agents = [...byName, ...byTagline].slice(0, 4).map<PaletteItem>((a) => ({
    id: `agent:${a.id}`,
    group: "Agents",
    label: a.name,
    hint: a.tagline,
    icon: <Avatar userId={a.mxid} name={a.name} size={18} isAgent />,
    run: () => ui().go({ type: "store", agentId: a.id }),
  }));
  const saved = rank(useSavedApps.getState().apps, q, (a) => a.title, 3).map<PaletteItem>((a) => ({
    id: `app:${a.appEventId}`,
    group: "Saved apps",
    label: a.title,
    icon: <Bookmark size={16} />,
    run: () => (ui().go({ type: "room", roomId: a.roomId }), ui().openAppIn(a.roomId, a.appEventId, "split")),
  }));
  return [...roomItems, ...friends, ...agents, ...saved, ...actions(q)];
}
