// Calls the homeserver Client-Server API on behalf of a user.
import { ApiError } from "../http/errors.js";

export interface MatrixApi {
  /** Resolves the user behind an access token, or null if the token is invalid. */
  whoami(accessToken: string): Promise<{ userId: string; deviceId: string | null } | null>;
  setDisplayName(accessToken: string, userId: string, displayName: string): Promise<void>;
  /** Whether the token's user is currently joined to the room (asked as that user). */
  isJoined(accessToken: string, roomId: string): Promise<boolean>;
}

const TIMEOUT_MS = 5_000;

export function createMatrixApi(homeserverUrl: string): MatrixApi {
  const call = async (path: string, accessToken: string, init: RequestInit = {}) => {
    try {
      return await fetch(`${homeserverUrl}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", ...init.headers },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ApiError(503, "homeserver_unavailable", "The homeserver is not reachable right now.");
    }
  };

  return {
    async whoami(accessToken) {
      const res = await call("/_matrix/client/v3/account/whoami", accessToken);
      if (res.status === 401 || res.status === 403) return null;
      if (!res.ok) throw new ApiError(503, "homeserver_unavailable", "The homeserver could not verify your session.");
      const body = (await res.json()) as { user_id?: unknown; device_id?: unknown };
      if (typeof body.user_id !== "string") return null;
      return { userId: body.user_id, deviceId: typeof body.device_id === "string" ? body.device_id : null };
    },

    async isJoined(accessToken, roomId) {
      const res = await call(`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/joined_members`, accessToken);
      if (res.status === 403 || res.status === 404) return false;
      if (!res.ok) throw new ApiError(503, "homeserver_unavailable", "The homeserver could not check the room.");
      return true; // Synapse only answers joined_members for current members.
    },

    async setDisplayName(accessToken, userId, displayName) {
      const res = await call(`/_matrix/client/v3/profile/${encodeURIComponent(userId)}/displayname`, accessToken, {
        method: "PUT",
        body: JSON.stringify({ displayname: displayName }),
      });
      if (!res.ok) throw new Error(`displayname update failed with HTTP ${res.status}`);
    },
  };
}
