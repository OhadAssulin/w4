// In-process pub/sub of SocialEvents keyed by account, and GET /events (SSE).
// Single-instance by design; swap EventBus for Postgres LISTEN/NOTIFY or Redis
// to run several API instances.
import type { FastifyInstance } from "fastify";
import type { SocialEvent } from "@w4/events";
import type { AppContext } from "../context.js";
import { userOf } from "../http/auth.js";

type Listener = (event: SocialEvent) => void;

export const HEARTBEAT_MS = 25_000;
/** Re-check the access token this often on long-lived streams. */
const REVALIDATE_EVERY_BEATS = 12;
const MAX_STREAMS_PER_ACCOUNT = 10;

export class EventBus {
  readonly #listeners = new Map<string, Set<Listener>>();

  subscribe(accountId: string, listener: Listener): () => void {
    let set = this.#listeners.get(accountId);
    if (!set) this.#listeners.set(accountId, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.#listeners.delete(accountId);
    };
  }

  publish(accountId: string, event: SocialEvent): void {
    for (const listener of this.#listeners.get(accountId) ?? []) {
      try {
        listener(event);
      } catch {
        // A broken stream must not affect other subscribers.
      }
    }
  }

  subscriberCount(accountId: string): number {
    return this.#listeners.get(accountId)?.size ?? 0;
  }
}

export function registerEventStream(app: FastifyInstance, ctx: AppContext): void {
  app.get("/events", { config: { auth: "user", queryToken: true } }, async (req, reply) => {
    const user = userOf(req);
    const token = req.accessToken as string;
    if (ctx.bus.subscriberCount(user.accountId) >= MAX_STREAMS_PER_ACCOUNT) {
      return reply.status(429).send({ error: { code: "too_many_streams", message: "Too many open event streams." } });
    }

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
    const unsubscribe = ctx.bus.subscribe(user.accountId, (event) => {
      res.write(`id: ${++id}\ndata: ${JSON.stringify(event)}\n\n`);
    });

    let beats = 0;
    const heartbeat = setInterval(() => {
      res.write(": ping\n\n");
      if (++beats % REVALIDATE_EVERY_BEATS !== 0) return;
      ctx.sessions.resolve(token).then(
        (principal) => {
          if (!principal) res.end();
        },
        () => {}, // homeserver hiccup: keep the stream, try again next time
      );
    }, HEARTBEAT_MS);
    heartbeat.unref();

    const close = () => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    // The response's "close" fires when the client goes away (or we end the stream).
    res.on("close", close);
    res.on("error", close);
  });
}
