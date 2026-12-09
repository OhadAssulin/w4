// Resolves an app card's HTML (inline or encrypted media) into a document
// served from an isolated w4app:// origin with the card's CSP.
import type { AppCard } from "@w4/events";
import { buildAppDocument, isFullDocument } from "@w4/app-kit";
import { bridge } from "../config";
import type { EncryptedFile } from "../matrix/attachments";
import { fetchEncryptedText, fetchMxcText } from "../matrix/media";

const htmlCache = new Map<string, Promise<string>>();

async function loadHtml(card: AppCard): Promise<string> {
  const r = card.resource;
  if (r.html) return r.html;
  if (r.file) return fetchEncryptedText(r.file as unknown as EncryptedFile);
  if (r.url) return fetchMxcText(r.url);
  throw new Error("This app has no content.");
}

/** `version`: the edit showing (an app its agent changed has new HTML under the same event id). */
export function appHtml(appEventId: string, card: AppCard, version = ""): Promise<string> {
  const key = `${appEventId}#${version}`;
  let p = htmlCache.get(key);
  if (!p) {
    p = loadHtml(card).then((html) =>
      // Fragments are W4-authored: give them the app kit (styles + runtime).
      isFullDocument(html) ? html : buildAppDocument({ title: card.title, html, csp: card.csp }),
    );
    p.catch(() => htmlCache.delete(key));
    htmlCache.set(key, p);
  }
  return p;
}

export async function registerAppDocument(appEventId: string, card: AppCard, version = ""): Promise<string> {
  const html = await appHtml(appEventId, card, version);
  return bridge.apps.register({
    html,
    connectDomains: card.csp?.connectDomains ?? [],
    resourceDomains: card.csp?.resourceDomains ?? [],
  });
}
