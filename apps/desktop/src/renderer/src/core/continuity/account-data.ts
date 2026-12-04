// Account data helpers for what syncs between your devices.
import type { MatrixClient } from "matrix-js-sdk";

export function readAccountData(c: MatrixClient, type: string): unknown {
  return (c.getAccountData(type as never) as { getContent(): unknown } | undefined)?.getContent();
}

export function writeAccountData(c: MatrixClient, type: string, content: unknown): Promise<unknown> {
  return (c.setAccountData as unknown as (t: string, body: unknown) => Promise<unknown>)(type, content);
}
