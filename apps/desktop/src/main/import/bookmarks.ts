// Bookmarks from a Chromium profile's "Bookmarks" file (JSON): every website
// in the bookmarks bar, other bookmarks and mobile (synced) bookmarks, once
// each. The bar's own top level is marked `onBar`: those become pinned sites.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ImportedBookmark } from "./types";

interface Node {
  type?: unknown;
  name?: unknown;
  url?: unknown;
  children?: unknown;
}

const isWeb = (url: string) => /^https?:\/\//i.test(url);

export function readBookmarks(profilePath: string): ImportedBookmark[] {
  const file = join(profilePath, "Bookmarks");
  if (!existsSync(file)) return [];
  let roots: Record<string, Node>;
  try {
    roots = ((JSON.parse(readFileSync(file, "utf8")) as { roots?: Record<string, Node> }).roots ?? {}) as Record<string, Node>;
  } catch {
    return [];
  }
  const byUrl = new Map<string, ImportedBookmark>();
  const add = (node: Node, onBar: boolean) => {
    const url = typeof node.url === "string" ? node.url : "";
    if (node.type !== "url" || !isWeb(url) || url.length > 8192) return;
    const known = byUrl.get(url);
    if (known) known.onBar ||= onBar;
    else byUrl.set(url, { url, title: typeof node.name === "string" ? node.name.slice(0, 500) : "", onBar });
  };
  const walk = (node: Node | undefined, depth: number, bar: boolean) => {
    if (!node || depth > 50) return;
    if (node.type === "url") return add(node, bar && depth === 1);
    if (Array.isArray(node.children)) for (const child of node.children as Node[]) walk(child, depth + 1, bar);
  };
  walk(roots.bookmark_bar, 0, true);
  walk(roots.other, 0, false);
  walk(roots.synced, 0, false);
  return [...byUrl.values()];
}
