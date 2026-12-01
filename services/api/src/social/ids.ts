// Validation for Matrix identifiers we accept in request bodies.
import { z } from "zod";

export const RoomId = z.string().max(255).regex(/^![^\s:]+:[^\s]+$/, "must be a Matrix room id (!opaque:server)");
export const UserId = z.string().max(255).regex(/^@[^\s:]+:[^\s]+$/, "must be a Matrix user id (@localpart:server)");
