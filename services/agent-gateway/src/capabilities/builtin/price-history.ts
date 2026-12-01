// builtin:price-history — clearly-labelled sample price history and a
// "good time to buy" signal. Deterministic per product so answers are stable.
import { z } from "zod";
import type { CapabilityManifest } from "@w4/events";
import { SAMPLE_NOTE, seededRandom, textResult, type Capability } from "../types.js";

const Args = z.object({
  product: z.string().min(1).describe("Product or service name, e.g. 'Fender Player II Stratocaster'."),
  currentPrice: z.number().positive().optional().describe("Today's price if known (major units)."),
  currency: z.string().length(3).default("USD"),
  months: z.number().int().min(3).max(24).default(12),
});

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function priceHistory(input: z.input<typeof Args>, now = new Date()) {
  const args = Args.parse(input);
  const rand = seededRandom(args.product.toLowerCase());
  const current = args.currentPrice ?? Math.round(40 + rand() * 1500);
  const points: { month: string; price: number }[] = [];
  for (let i = args.months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const m = d.getUTCMonth();
    const seasonal = m === 10 ? -0.12 : m === 0 ? -0.06 : m === 6 ? -0.04 : 0;
    const drift = (i / args.months) * (rand() * 0.1 - 0.03);
    const noise = (rand() - 0.5) * 0.08;
    const price = i === 0 ? current : Math.round(current * (1 + seasonal + drift + noise));
    points.push({ month: `${MONTHS[m]} ${d.getUTCFullYear()}`, price });
  }
  const prices = points.map((p) => p.price);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
  const lowPoint = points[prices.indexOf(low)]!;
  const signal = current <= low * 1.03 ? "good-time-to-buy" : current <= avg ? "fair-price" : "consider-waiting";
  const advice =
    signal === "good-time-to-buy"
      ? "Near the lowest price of the period: a good time to buy."
      : signal === "fair-price"
        ? "Around or below the typical price: fair, but not a standout deal."
        : `Above the typical price. Prices dipped to about ${low} around ${lowPoint.month}; waiting for a sale may pay off.`;
  return { product: args.product, currency: args.currency, current, low, high, average: avg, lowestMonth: lowPoint.month, signal, advice, points, sample: true, note: SAMPLE_NOTE };
}

export function priceHistoryCapability(manifest: CapabilityManifest): Capability {
  return {
    id: manifest.id,
    manifest,
    async listTools() {
      return [
        {
          name: "price_history",
          title: "Price history",
          description:
            "Price trend for a product over recent months with low/high/average and a 'good time to buy' signal. SAMPLE/ESTIMATED data only — always tell people it's an estimate.",
          inputSchema: z.toJSONSchema(Args, { io: "input" }) as Record<string, unknown>,
        },
      ];
    },
    async callTool(name, args) {
      if (name !== "price_history") return textResult(`Unknown tool ${name}`, undefined, true);
      const parsed = Args.safeParse(args);
      if (!parsed.success) return textResult(`Invalid arguments: ${parsed.error.message}`, undefined, true);
      const r = priceHistory(parsed.data);
      const span = `${r.points.length}-month`;
      return textResult(`${r.product}: now ${r.current} ${r.currency}; ${span} low ${r.low}, high ${r.high}, average ${r.average}. ${r.advice} (${SAMPLE_NOTE})`, r);
    },
  };
}
