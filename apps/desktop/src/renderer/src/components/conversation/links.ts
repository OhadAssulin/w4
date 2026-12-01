import { bridge } from "@/core/config";
import { useUi } from "@/stores/ui";

/** Real websites open in an Old Web tab, right next to the conversation. */
export function openInOldWeb(url: string): void {
  bridge.oldWeb.open(url);
  useUi.getState().go({ type: "oldweb" });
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
