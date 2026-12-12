// push_devices: the devices that get notifications from the server.
import type { Queryable } from "../db/connection.js";
import { randomToken } from "../lib/crypto.js";

export interface PushDeviceRow {
  id: string;
  account_id: string;
  device_id: string;
  platform: "mac";
  name: string | null;
  pushkey: string;
}

/** Adds the device, or returns it as it is (its pushkey stays the same). */
export async function upsertDevice(sql: Queryable, accountId: string, deviceId: string, name: string | null): Promise<PushDeviceRow> {
  const [row] = await sql<PushDeviceRow[]>`
    insert into push_devices (id, account_id, device_id, platform, name, pushkey)
    values (${`pd_${randomToken(12)}`}, ${accountId}, ${deviceId}, 'mac', ${name}, ${randomToken(32)})
    on conflict (account_id, device_id, platform)
      do update set name = coalesce(excluded.name, push_devices.name), last_seen_at = now()
    returning id, account_id, device_id, platform, name, pushkey`;
  return row!;
}

export async function deviceOf(sql: Queryable, accountId: string, deviceId: string): Promise<PushDeviceRow | null> {
  const rows = await sql<PushDeviceRow[]>`
    select id, account_id, device_id, platform, name, pushkey from push_devices
    where account_id = ${accountId} and device_id = ${deviceId} and platform = 'mac'`;
  return rows[0] ?? null;
}

export async function devicesByPushkey(sql: Queryable, pushkeys: string[]): Promise<Map<string, string>> {
  if (!pushkeys.length) return new Map();
  const rows = await sql<{ id: string; pushkey: string }[]>`
    select id, pushkey from push_devices where pushkey = any(${pushkeys}::text[])`;
  return new Map(rows.map((r) => [r.pushkey, r.id]));
}

export async function removeDevice(sql: Queryable, accountId: string, deviceId: string): Promise<boolean> {
  const rows = await sql`delete from push_devices where account_id = ${accountId} and device_id = ${deviceId} and platform = 'mac' returning id`;
  return rows.length > 0;
}

export async function touchDevice(sql: Queryable, id: string): Promise<void> {
  await sql`update push_devices set last_seen_at = now() where id = ${id}`;
}

/** Devices that haven't connected for this long are signed out in practice. */
export async function sweepDevices(sql: Queryable, olderThanDays = 90): Promise<void> {
  await sql`delete from push_devices where last_seen_at < now() - make_interval(days => ${olderThanDays})`;
}
