// Calls: LiveKit access tokens for MatrixRTC sessions.
// The client joins the call in the Matrix room (MatrixRTC membership); media flows
// through LiveKit, end-to-end encrypted with keys shared over Matrix. This route
// only lets current room members into that room's LiveKit room.
import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { forbidden, notFound, unauthorized } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { sha256Hex } from "../lib/crypto.js";
import { RoomId } from "../social/ids.js";

const TOKEN_TTL = "6h";
const Body = z.object({ roomId: RoomId });

/** The LiveKit room for a Matrix room: stable, and doesn't reveal the room id. */
export const livekitRoomFor = (roomId: string) => `w4-${sha256Hex(roomId).slice(0, 32)}`;

export function registerCallRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post("/calls/token", { config: { auth: "user", ...limit(60, "1 minute") } }, async (req) => {
    const livekit = ctx.config.livekit;
    if (!livekit) throw notFound("Calls aren't enabled on this server.");
    const { roomId } = parse(Body, req.body);
    const token = req.accessToken;
    const who = token ? await ctx.matrix.whoami(token) : null;
    if (!token || !who?.deviceId) throw unauthorized();
    if (!(await ctx.matrix.isJoined(token, roomId))) throw forbidden("not_in_room", "Join the conversation to join its call.");

    const me = userOf(req);
    // MatrixRTC's LiveKit identity for a member is "<user id>:<device id>"; keys are mapped by it.
    const identity = `${me.userId}:${who.deviceId}`;
    const room = livekitRoomFor(roomId);
    const jwt = await new SignJWT({
      name: me.userId,
      video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(livekit.apiKey)
      .setSubject(identity)
      .setNotBefore("0s")
      .setExpirationTime(TOKEN_TTL)
      .setJti(crypto.randomUUID())
      .sign(new TextEncoder().encode(livekit.apiSecret));
    return { token: jwt, room, identity };
  });
}
