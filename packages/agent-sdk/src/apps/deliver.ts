// Apps go out inline when small enough; bigger documents are uploaded as
// (encrypted) media and the card points at them.
import type { AppCard } from "@w4/events";
import type { AgentCore } from "../core.js";
import { appMessageContent, needsUpload } from "./cards.js";

export async function deliverableCard(core: AgentCore, roomId: string, card: AppCard): Promise<AppCard> {
  const html = card.resource.html;
  if (!html || !needsUpload(appMessageContent(card))) return card;
  const info = await core.rooms.info(roomId);
  const client = core.client;
  const resource = { ...card.resource };
  delete resource.html;
  if (info.isEncrypted && client.crypto) {
    const { buffer, file } = await client.crypto.encryptMedia(Buffer.from(html, "utf8"));
    const url = await client.uploadContent(buffer, "application/octet-stream", "app.html");
    return { ...card, resource: { ...resource, file: { ...file, url } } };
  }
  const url = await client.uploadContent(Buffer.from(html, "utf8"), "text/html", "app.html");
  return { ...card, resource: { ...resource, url } };
}
