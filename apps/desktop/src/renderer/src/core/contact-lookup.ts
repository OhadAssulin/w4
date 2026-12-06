// Finding people by email or phone number. Only peppered hashes leave this
// device (sha256 of "<address> <medium> <pepper>", like Matrix identity servers).
import { contactHashInput, type Profile } from "@w4/events";
import { api } from "./api";
import { asContact } from "./contact-address";

export { asContact } from "./contact-address";

async function hash(input: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let pepper: Promise<string> | null = null;

/** Who's on W4 with that email or phone number (and lets people find them that way). */
export async function findByContact(input: string): Promise<Profile[]> {
  const contact = asContact(input);
  if (!contact) return [];
  pepper ??= api.contactPepper().then((r) => r.pepper).catch((err: unknown) => {
    pepper = null;
    throw err;
  });
  const h = await hash(contactHashInput(contact.address, contact.medium, await pepper));
  return (await api.lookupContacts([h])).map((m) => m.profile);
}
