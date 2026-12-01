// Logger options. Request logs carry the route pattern, never query strings,
// tokens, codes or contact data.
import type { FastifyRequest, FastifyServerOptions } from "fastify";

/** Path with long opaque segments (tokens, ids) masked, for unmatched routes. */
export function maskedPath(url: string): string {
  const path = url.split("?")[0] ?? "";
  return path
    .split("/")
    .map((seg) => (seg.length >= 16 || seg.includes("@") ? ":redacted" : seg))
    .join("/");
}

export function loggerOptions(level: string): FastifyServerOptions["logger"] {
  if (level === "silent") return false;
  return {
    level,
    redact: { paths: ["req.headers.authorization", "req.headers.cookie"], remove: true },
    serializers: {
      req: (req: FastifyRequest) => ({
        method: req.method,
        route: req.routeOptions?.url ?? maskedPath(req.url),
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  };
}
