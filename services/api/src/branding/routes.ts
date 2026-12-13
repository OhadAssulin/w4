// GET /branding: the name, logo and colours this server's apps show (no sign-in needed:
// the welcome screen uses it). GET /branding/{logo,logo-dark,icon}: the images themselves,
// for places that can't take a data: URL (the sign-in email).
import type { FastifyInstance } from "fastify";
import type { Branding } from "@w4/events";
import type { AppContext } from "../context.js";
import { notFound } from "../http/errors.js";
import { ASSET_NAMES, type AssetName } from "./source.js";

const isAsset = (v: string): v is AssetName => (ASSET_NAMES as readonly string[]).includes(v);

export function registerBrandingRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/branding", async (_req, reply): Promise<Branding> => {
    const { info } = await ctx.brand.get();
    reply.header("cache-control", "public, max-age=60");
    return info;
  });

  app.get<{ Params: { asset: string } }>("/branding/:asset", async (req, reply) => {
    const name = req.params.asset;
    const asset = isAsset(name) ? (await ctx.brand.get()).assets[name] : undefined;
    if (!asset) throw notFound("This server has no such brand image.");
    return reply
      .headers({
        "content-type": asset.type,
        "cache-control": "public, max-age=300",
        // An SVG opened on its own must not run anything on the API's origin.
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      })
      .send(asset.data);
  });
}
