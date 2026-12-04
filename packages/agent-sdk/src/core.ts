// Shared internals every room handle and context uses.
import type { MatrixClient } from "@vector-im/matrix-bot-sdk";
import type { Logger } from "./log.js";
import type { RoomDirectory } from "./matrix/rooms.js";
import type { AppStateStore } from "./apps/store.js";
import type { ApprovalBroker } from "./mandates/approvals.js";
import type { MandateLedger } from "./mandates/ledger.js";
import type { RecentSet } from "./util/async.js";
import type { ActivityBroadcaster } from "./room/activity.js";
import type { PlatformApi } from "./platform/api.js";

export interface AgentCore {
  client: MatrixClient;
  userId: string;
  displayName: string;
  log: Logger;
  rooms: RoomDirectory;
  apps: AppStateStore;
  approvals: ApprovalBroker;
  ledger: MandateLedger;
  /** Event ids this agent sent (reply detection). */
  sent: RecentSet;
  historyLimit: number;
  /** Live "what I'm doing" updates per room. */
  activity: ActivityBroadcaster;
  /** The W4 API as this agent: installs, settings, outreach. */
  platform: PlatformApi;
}
