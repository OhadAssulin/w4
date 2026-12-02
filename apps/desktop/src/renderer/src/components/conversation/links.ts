import { bridge } from "@/core/config";
import { openSite } from "@/screens/oldweb/oldweb-store";

/** Real websites open in an Old Web tab, listed in the sidebar like a conversation. */
export function openInOldWeb(url: string): void {
  openSite(url);
}

/** Click handler for rendered message HTML: route links instead of navigating. */
export function onContentClick(e: React.MouseEvent): void {
  const a = (e.target as HTMLElement).closest("a");
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute("href") ?? "";
  if (href.startsWith("https://matrix.to/")) return;
  if (/^https?:\/\//i.test(href)) {
    if (e.metaKey) void bridge.openExternal(href);
    else openInOldWeb(href);
  }
}
