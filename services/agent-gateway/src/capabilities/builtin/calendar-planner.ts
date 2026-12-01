// builtin:calendar-planner — find times that work for everyone, from the
// constraints people stated in the conversation ("after 9:15", "home by 11:30").
import { z } from "zod";
import type { CapabilityManifest } from "@w4/events";
import { textResult, type Capability } from "../types.js";

const Time = z.string().regex(/^\d{1,2}:\d{2}$/, "HH:MM (24h)");
const Range = z.object({ from: Time, to: Time });

const Args = z.object({
  date: z.string().optional().describe("Day being planned, free text or YYYY-MM-DD (echoed back)."),
  durationMinutes: z.number().int().min(15).max(24 * 60).default(60),
  window: Range.default({ from: "07:00", to: "22:00" }).describe("Hours to consider."),
  people: z
    .array(
      z.object({
        name: z.string(),
        available: z.array(Range).optional().describe("When this person is free. Omit if they only gave limits."),
        notBefore: Time.optional().describe("Can't start before (e.g. 'I can arrive after 9:15' → 09:15)."),
        notAfter: Time.optional().describe("Must be finished by (e.g. 'home before 11:30' minus travel → 11:00)."),
      }),
    )
    .min(1),
});

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

type Span = [number, number];

function intersect(a: Span[], b: Span[]): Span[] {
  const out: Span[] = [];
  for (const [s1, e1] of a) for (const [s2, e2] of b) {
    const s = Math.max(s1, s2);
    const e = Math.min(e1, e2);
    if (e > s) out.push([s, e]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

export function findCommonTime(input: z.input<typeof Args>) {
  const args = Args.parse(input);
  let free: Span[] = [[toMin(args.window.from), toMin(args.window.to)]];
  for (const p of args.people) {
    let mine: Span[] = p.available?.length ? p.available.map((r) => [toMin(r.from), toMin(r.to)] as Span) : [[0, 24 * 60]];
    if (p.notBefore || p.notAfter) mine = intersect(mine, [[p.notBefore ? toMin(p.notBefore) : 0, p.notAfter ? toMin(p.notAfter) : 24 * 60]]);
    free = intersect(free, mine);
  }
  const slots: { start: string; end: string }[] = [];
  for (const [s, e] of free) {
    // Prefer friendly start times (:00, :15, :30, :45).
    for (let t = Math.ceil(s / 15) * 15; t + args.durationMinutes <= e && slots.length < 5; t += 15) {
      slots.push({ start: toTime(t), end: toTime(t + args.durationMinutes) });
    }
  }
  const best = slots.find((x) => x.start.endsWith(":00") || x.start.endsWith(":30")) ?? slots[0] ?? null;
  return {
    date: args.date ?? null,
    durationMinutes: args.durationMinutes,
    commonWindows: free.map(([s, e]) => ({ from: toTime(s), to: toTime(e) })),
    slots,
    best,
    reason: best
      ? `Everyone is free ${free.map(([s, e]) => `${toTime(s)}–${toTime(e)}`).join(", ")}; ${best.start} leaves room for everyone's limits.`
      : "There's no time that fits everyone's stated limits. Ask who can be flexible.",
  };
}

export function calendarPlannerCapability(manifest: CapabilityManifest): Capability {
  return {
    id: manifest.id,
    manifest,
    async listTools() {
      return [
        {
          name: "find_common_time",
          title: "Find a time for everyone",
          description:
            "Given each person's stated availability or limits (from the conversation), returns the windows that work for everyone and suggested start times. Use it before proposing times to a group.",
          inputSchema: z.toJSONSchema(Args, { io: "input" }) as Record<string, unknown>,
        },
      ];
    },
    async callTool(name, args) {
      if (name !== "find_common_time") return textResult(`Unknown tool ${name}`, undefined, true);
      const parsed = Args.safeParse(args);
      if (!parsed.success) return textResult(`Invalid arguments: ${parsed.error.message}`, undefined, true);
      const r = findCommonTime(parsed.data);
      return textResult(r.best ? `Best: ${r.best.start}–${r.best.end}. ${r.reason}` : r.reason, r);
    },
  };
}
