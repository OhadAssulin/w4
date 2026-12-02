// Account rows and their public/private projections.
import { DEFAULT_DISPLAY_NAME, type Me, type Profile } from "@w4/events";
import type { Queryable } from "../db/connection.js";

export interface AccountRow {
  id: string;
  localpart: string;
  user_id: string;
  display_name: string;
  handle: string | null;
  avatar_url: string | null;
  bio: string;
  email: string | null;
  phone: string | null;
  discoverable: boolean;
  onboarded: boolean;
  personal_agent_room_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export function toProfile(row: AccountRow): Profile {
  return {
    userId: row.user_id,
    displayName: row.display_name || row.handle || DEFAULT_DISPLAY_NAME,
    handle: row.handle,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    isAgent: false,
  };
}

export function toMe(row: AccountRow): Me {
  return {
    ...toProfile(row),
    email: row.email,
    phone: row.phone,
    discoverable: row.discoverable,
    onboarded: row.onboarded,
    personalAgentRoomId: row.personal_agent_room_id,
  };
}

export async function accountById(sql: Queryable, id: string): Promise<AccountRow | null> {
  const rows = await sql<AccountRow[]>`select * from accounts where id = ${id}`;
  return rows[0] ?? null;
}

export async function accountByUserId(sql: Queryable, userId: string): Promise<AccountRow | null> {
  const rows = await sql<AccountRow[]>`select * from accounts where user_id = ${userId}`;
  return rows[0] ?? null;
}

/** Either direction: a has blocked b, or b has blocked a. */
export async function isBlockedEitherWay(sql: Queryable, a: string, b: string): Promise<boolean> {
  const rows = await sql`
    select 1 from blocks
    where (blocker_id = ${a} and blocked_id = ${b}) or (blocker_id = ${b} and blocked_id = ${a})
    limit 1`;
  return rows.length > 0;
}
