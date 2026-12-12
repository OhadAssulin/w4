// What every website's page shares (a tab's, a room layout's website area's, a
// popup's): its profile's browser session, its web preferences, where it's drawn,
// its snapshot, its favicon.
import { session, type Session, type WebContentsView } from "electron";
import { join } from "node:path";
import type { PageShot, Rect } from "../../shared/ipc";
import { chromeUserAgent } from "./user-agent";

/** A page's snapshot, as a JPEG data: URL, with where it's drawn. */
export async function shotOf(view: WebContentsView, rect: Rect): Promise<PageShot | null> {
  // Hidden (covered) pages too: they stay hidden while painted for the snapshot.
  const image = await view.webContents.capturePage(undefined, { stayHidden: true }).catch(() => null);
  if (!image || image.isEmpty()) return null;
  return { rect, url: `data:image/jpeg;base64,${image.toJPEG(82).toString("base64")}` };
}

/**
 * One browser session per profile (like Arc/Dia): each profile keeps its own
 * logins and storage. Personal uses the original partition, so logins from
 * before profiles stay where they were.
 */
const sessions = new Map<string, Session>();
export const partitionFor = (profile = "personal") => (profile === "personal" ? "persist:oldweb" : `persist:oldweb-${profile.replace(/[^a-z0-9-]/g, "")}`);
export function webSession(profile?: string): Session {
  const partition = partitionFor(profile);
  const known = sessions.get(partition);
  if (known) return known;
  const s = session.fromPartition(partition);
  // Websites see Chrome, not Electron (some, like Google's sign-in, turn Electron away).
  s.setUserAgent(chromeUserAgent());
  // W4 Passwords' autofill, in every frame's isolated world (see preload/autofill.ts).
  s.registerPreloadScript({ type: "frame", id: "w4-autofill", filePath: join(import.meta.dirname, "../preload/autofill.cjs") });
  s.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === "fullscreen"));
  sessions.set(partition, s);
  return s;
}

/** Is this one of the websites' sessions (not W4's own)? */
export const isWebSession = (s: Session) => [...sessions.values()].includes(s);

/** A website page's settings, apart from its session: sandboxed, isolated, the preload in iframes too (autofill), offscreen for the screenshot harness. */
export const pagePreferences = (): Electron.WebPreferences => ({
  sandbox: true,
  contextIsolation: true,
  nodeIntegrationInSubFrames: true,
  offscreen: Boolean(process.env.W4_SCREENSHOT),
});

/** What website views need: those settings, in the profile's session. */
export const webPreferences = (profile?: string): Electron.WebPreferences => ({ ...pagePreferences(), session: webSession(profile) });

export const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Favicons are fetched here and handed to the UI as data: URLs (its CSP blocks remote images). */
export async function faviconDataUrl(url: string): Promise<string | null> {
  if (!/^https?:\/\//i.test(url)) return url.startsWith("data:image/") ? url : null;
  try {
    const res = await webSession().fetch(url, { signal: AbortSignal.timeout(5000) });
    const type = res.headers.get("content-type") ?? "image/x-icon";
    if (!res.ok || !type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 64_000) return null;
    return `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function roundRect(r: Rect): Rect {
  return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
}

/** Shows a page at `rect` (on whole pixels), or hides it when `rect` is null. */
export function placeView(view: WebContentsView, rect: Rect | null): void {
  view.setVisible(rect !== null);
  if (rect) view.setBounds(roundRect(rect));
}
