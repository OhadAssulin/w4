import type { DesktopConfig } from "../../../shared/ipc";

export const config: DesktopConfig = window.w4.config;
export const bridge = window.w4;

/** Matrix id of the personal agent every account gets. */
export function scoutMxid(homeserverUserId: string): string {
  const server = homeserverUserId.split(":").slice(1).join(":") || "w4.local";
  return `@agent-scout:${server}`;
}
