import { bridge } from "@/core/config";
import { openConversationLink } from "@/core/conversation-links";
import { openInPopup } from "@/core/web-popups";
import { permalinkParts, pickAbilityAgain, showApp } from "./app-refs";

/** Click handler for rendered message HTML: route links instead of navigating (a conversation's link opens it). */
export function onContentClick(e: React.MouseEvent): void {
  const a = (e.target as HTMLElement).closest("a");
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute("href") ?? "";
  if (href.startsWith("https://matrix.to/")) {
    const [first] = permalinkParts(href);
    const app = a.getAttribute("data-w4-app");
    const ability = a.getAttribute("data-w4-ability");
    if (app && first) void showApp(first, app);
    else if (ability && first) pickAbilityAgain(first, ability, a.textContent ?? "");
    else openConversationLink(href);
    return;
  }
  if (openConversationLink(href)) return;
  if (/^https?:\/\//i.test(href)) {
    // ⌘-click: your default browser. Otherwise like a new window: in a popup first (a tab from there).
    if (e.metaKey) void bridge.openExternal(href);
    else openInPopup(href);
  }
}
