// Validation for Matrix identifiers we accept in request bodies.
import { z } from "zod";

/**
 * Matrix room ids. Up to room version 11 they look like "!opaque:server";
 * from room version 12 (MSC4291) the id is "!" + the create event's hash
 * (unpadded url-safe base64) with no server part. Accept both.
 */
export const RoomId = z
  .string()
  .max(255)
  .regex(/^!(?:[^\s:]+:[^\s]+|[A-Za-z0-9_-]{20,})$/, "must be a Matrix room id (!opaque:server or a v12 !hash)");
export const UserId = z.string().max(255).regex(/^@[^\s:]+:[^\s]+$/, "must be a Matrix user id (@localpart:server)");
