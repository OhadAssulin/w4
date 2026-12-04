// How someone looks to you: the picture you chose, else theirs.
//  agents: your pick → the first of its store pictures → its avatar URL → its emoji tile
//  people: your pick → their profile photo → initials
import type { AgentRecord } from "@w4/events";
import { pictureOverride } from "./contacts";
import { agentRecord } from "./identity";

export type AgentLook = { kind: "image"; url: string } | { kind: "emoji"; emoji: string; color: string };

const isUrl = (s: string | undefined): s is string => Boolean(s && /^(https?:|mxc:)/.test(s));

export function agentLook(mxid: string | undefined, rec?: Pick<AgentRecord, "avatar" | "color"> & { pictures?: AgentRecord["pictures"] }): AgentLook {
  const r = rec ?? (mxid ? agentRecord(mxid) : undefined);
  const emoji: AgentLook = { kind: "emoji", emoji: r?.avatar && !isUrl(r.avatar) ? r.avatar : "🤖", color: r?.color ?? "" };
  const chosen = mxid ? pictureOverride(mxid) : undefined;
  if (chosen === "emoji") return emoji;
  if (isUrl(chosen)) return { kind: "image", url: chosen };
  const first = r?.pictures?.[0]?.url;
  if (isUrl(first)) return { kind: "image", url: first };
  if (isUrl(r?.avatar)) return { kind: "image", url: r.avatar };
  return emoji;
}

/** A person's picture: yours for them, else their own. */
export function personPicture(userId: string, own: string | null | undefined): string | null {
  const chosen = pictureOverride(userId);
  return isUrl(chosen) ? chosen : (own ?? null);
}
