// Push from the server, Mac first. The Mac app registers its device here, sets a
// Synapse pusher pointing at our gateway, and keeps GET /push/stream open; Synapse
// POSTs each notification to /_matrix/push/v1/notify (the Matrix Push Gateway API)
// and we relay it to that device's stream. iPhone and Android need APNs / FCM.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";
import { badRequest, notFound } from "../http/errors.js";
import { parse } from "../http/validate.js";
import { devicePush, MAC_APP_ID, NotifyRequest, splitDevices } from "./gateway.js";
import { deviceOf, devicesByPushkey, removeDevice, sweepDevices, touchDevice, upsertDevice } from "./repo.js";

export const PUSH_HEARTBEAT_MS = 25_000;
/** Re-check the access token (and that the device is still registered) this often. */
const REVALIDATE_EVERY_BEATS = 12;
const MAX_STREAMS_PER_DEVICE = 3;

const DeviceId = z.string().min(1).max(64);
const RegisterBody = z.object({ deviceId: DeviceId.optional(), name: z.string().trim().max(100).optional() });

export function registerPushRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.put("/push/devices/mac", { config: { auth: "user" } }, async (req) => {
    const me = userOf(req);
    const body = parse(RegisterBody, req.body);
    // The device the token was issued to; the body's only if the homeserver doesn't say.
    const who = await ctx.matrix.whoami(req.accessToken as string);
    const deviceId = who?.deviceId ?? body.deviceId;
    if (!deviceId) throw badRequest("device_required", "Say which device this is (deviceId).");
    if (Math.random() < 0.05) await sweepDevices(ctx.sql);
    const row = await upsertDevice(ctx.sql, me.accountId, deviceId, body.name || null);
    return { deviceId: row.device_id, pushkey: row.pushkey, appId: MAC_APP_ID, gatewayUrl: ctx.config.pushGatewayUrl };
  });

  app.delete("/push/devices/mac/:deviceId", { config: { auth: "user" } }, async (req) => {
    const me = userOf(req);
    const { deviceId } = parse(z.object({ deviceId: DeviceId }), req.params);
    return { removed: await removeDevice(ctx.sql, me.accountId, deviceId) };
  });

  app.get("/push/stream", { config: { auth: "user", queryToken: true, rateLimit: false } }, async (req, reply) => {
    const me = userOf(req);
    const token = req.accessToken as string;
    const { deviceId } = parse(z.object({ deviceId: DeviceId }), req.query);
    const device = await deviceOf(ctx.sql, me.accountId, deviceId);
    if (!device) throw notFound("This device isn't registered for push. Register it first.");
    if (ctx.push.streamCount(device.id) >= MAX_STREAMS_PER_DEVICE) {
      return reply.status(429).send({ error: { code: "too_many_streams", message: "Too many open push streams for this device." } });
    }
    await touchDevice(ctx.sql, device.id);

    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write("retry: 5000\n: connected\n\n");
    let id = 0;
    const unsubscribe = ctx.push.subscribe(device.id, (push) => res.write(`id: ${++id}\ndata: ${JSON.stringify(push)}\n\n`));

    let beats = 0;
    const heartbeat = setInterval(() => {
      res.write(": ping\n\n");
      if (++beats % REVALIDATE_EVERY_BEATS !== 0) return;
      Promise.all([ctx.sessions.resolve(token), deviceOf(ctx.sql, me.accountId, deviceId)]).then(
        ([principal, still]) => {
          if (!principal || !still) res.end();
          else void touchDevice(ctx.sql, device.id).catch(() => undefined);
        },
        () => {}, // homeserver or database hiccup: keep the stream, try again next time
      );
    }, PUSH_HEARTBEAT_MS);
    heartbeat.unref();
    const close = () => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    res.on("close", close);
    res.on("error", close);
  });

  // The Matrix Push Gateway API. Synapse calls it once per notification (see
  // infra/synapse/homeserver.template.yaml: ip_range_whitelist lets it reach us).
  app.post("/_matrix/push/v1/notify", { config: { rateLimit: false } }, async (req, reply) => {
    const parsed = NotifyRequest.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: { code: "bad_notification", message: "Not a push gateway notification." } });
    const { ours, foreign } = splitDevices(parsed.data);
    const known = await devicesByPushkey(ctx.sql, ours.map((d) => d.pushkey));
    const rejected = [...foreign];
    let delivered = 0;
    for (const d of ours) {
      const deviceKey = known.get(d.pushkey);
      // Unknown pushkeys are rejected, so Synapse removes their pushers.
      if (!deviceKey) rejected.push(d.pushkey);
      else delivered += ctx.push.publish(deviceKey, devicePush(parsed.data, d.highlight));
    }
    req.log.debug({ devices: ours.length, delivered, rejected: rejected.length }, "push notify");
    return { rejected };
  });
}
