// builtin:markets — sample quotes and portfolio maths, always labelled as sample data.
import { z } from "zod";
import type { CapabilityManifest } from "@w4/events";
import { SAMPLE_NOTE, seededRandom, textResult, type Capability } from "../types.js";

const QuoteArgs = z.object({ symbols: z.array(z.string().min(1).max(12)).min(1).max(20) });
const PortfolioArgs = z.object({
  holdings: z.array(z.object({ symbol: z.string(), shares: z.number().positive(), costBasis: z.number().positive().optional() })).min(1),
});

export function sampleQuote(symbol: string, day = new Date().toISOString().slice(0, 10)) {
  const base = seededRandom(symbol.toUpperCase());
  const price = Math.round((20 + base() * 480) * 100) / 100;
  const today = seededRandom(symbol.toUpperCase() + day);
  const changePct = Math.round((today() - 0.5) * 600) / 100;
  return { symbol: symbol.toUpperCase(), price, changePct, currency: "USD", sample: true };
}

export function marketsCapability(manifest: CapabilityManifest): Capability {
  return {
    id: manifest.id,
    manifest,
    async listTools() {
      return [
        {
          name: "quote",
          description: "Sample quotes for tickers (price, daily change). SAMPLE data, not live — say so.",
          inputSchema: z.toJSONSchema(QuoteArgs) as Record<string, unknown>,
        },
        {
          name: "portfolio",
          description: "Value, daily change and gain/loss for holdings using sample quotes. SAMPLE data, not live — say so.",
          inputSchema: z.toJSONSchema(PortfolioArgs, { io: "input" }) as Record<string, unknown>,
        },
      ];
    },
    async callTool(name, args) {
      if (name === "quote") {
        const p = QuoteArgs.safeParse(args);
        if (!p.success) return textResult(`Invalid arguments: ${p.error.message}`, undefined, true);
        const quotes = p.data.symbols.map((s) => sampleQuote(s));
        return textResult(quotes.map((q) => `${q.symbol} ${q.price} (${q.changePct >= 0 ? "+" : ""}${q.changePct}%)`).join(", ") + ` — ${SAMPLE_NOTE}`, { quotes, note: SAMPLE_NOTE });
      }
      if (name === "portfolio") {
        const p = PortfolioArgs.safeParse(args);
        if (!p.success) return textResult(`Invalid arguments: ${p.error.message}`, undefined, true);
        const rows = p.data.holdings.map((h) => {
          const q = sampleQuote(h.symbol);
          const value = Math.round(q.price * h.shares * 100) / 100;
          const gain = h.costBasis ? Math.round((q.price - h.costBasis) * h.shares * 100) / 100 : null;
          return { ...q, shares: h.shares, value, gain };
        });
        const total = Math.round(rows.reduce((a, r) => a + r.value, 0) * 100) / 100;
        const dayChange = Math.round(rows.reduce((a, r) => a + (r.value * r.changePct) / 100, 0) * 100) / 100;
        return textResult(`Portfolio value ${total} USD, today ${dayChange >= 0 ? "+" : ""}${dayChange} USD — ${SAMPLE_NOTE}`, { rows, total, dayChange, note: SAMPLE_NOTE });
      }
      return textResult(`Unknown tool ${name}`, undefined, true);
    },
  };
}
