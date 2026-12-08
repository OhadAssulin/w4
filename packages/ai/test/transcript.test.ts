import { describe, expect, it } from "vitest";
import { buildTranscript, estimateTokens, lineTime, parseCitations, planChunks, stripCitations } from "../src/transcript";

const TZ = "Asia/Jerusalem";
const at = (iso: string) => Date.parse(iso);

describe("buildTranscript", () => {
  it("writes one line per message with its ref, local time, sender and context", () => {
    const { lines, refs } = buildTranscript([
      { id: "$a", sender: "Dana", ts: at("2026-12-02T12:05:00Z"), text: "Venue?" },
      { id: "$b", sender: "Avi", ts: at("2026-12-02T12:07:00Z"), text: "The museum\nat 10", thread: "Venue", replyTo: "Dana" },
      { id: "$c", sender: "Noa", ts: at("2026-12-03T08:00:00Z"), text: "[photo]" },
      { id: "$d", sender: "Dana", ts: at("2026-12-03T08:01:00Z"), text: "@Ava can you?", mentionsMe: true },
    ], { timeZone: TZ });
    expect(lines).toEqual([
      "[1] Wed 2026-12-02 14:05 Dana: Venue?",
      '[2] Wed 2026-12-02 14:07 Avi (in thread "Venue", replying to Dana): The museum\n    at 10',
      "[3] Thu 2026-12-03 10:00 Noa: [photo]",
      "[4] Thu 2026-12-03 10:01 Dana (mentions you): @Ava can you?",
    ]);
    expect(refs).toEqual({ 1: "$a", 2: "$b", 3: "$c", 4: "$d" });
  });
  it("marks what was already read and what's new, and continues numbering from firstRef", () => {
    const { lines, refs } = buildTranscript([
      { id: "$a", sender: "Dana", ts: 0, text: "old", section: "read" },
      { id: "$b", sender: "Dana", ts: 0, text: "new 1", section: "new" },
      { id: "$c", sender: "Dana", ts: 0, text: "new 2", section: "new" },
    ], { timeZone: "UTC", firstRef: 40 });
    expect(lines.filter((l) => !l.startsWith("["))).toEqual(["— Already read (for context) —", "— New since you last read —"]);
    expect(Object.keys(refs)).toEqual(["40", "41", "42"]);
  });
  it("uses the time zone's wall clock across DST", () => {
    expect(lineTime(at("2026-07-01T09:00:00Z"), TZ)).toBe("Wed 2026-07-01 12:00");
    expect(lineTime(at("2026-12-01T09:00:00Z"), TZ)).toBe("Tue 2026-12-01 11:00");
  });
});

describe("planChunks", () => {
  const lines = Array.from({ length: 300 }, (_, i) => `[${i + 1}] Tue 2026-12-02 10:00 Dana: ${"x".repeat(400)}`);
  it("is one pass when the transcript fits in 60% of the window", () => {
    expect(planChunks(lines, 1_000_000).chunks).toHaveLength(1);
  });
  it("splits into chunks that each fit, keeping every line once, in order", () => {
    const { chunks } = planChunks(lines, 40_000, { chunkTokens: 10_000 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(estimateTokens(c)).toBeLessThanOrEqual(10_000);
    expect(chunks.flat()).toEqual(lines);
  });
  it("cuts a line that's longer than a chunk", () => {
    const { chunks } = planChunks(["short", "y".repeat(100_000)], 10_000, { chunkTokens: 1_000 });
    expect(chunks[1]![0]!.length).toBe(4_000);
    expect(chunks[1]![0]!.endsWith("…")).toBe(true);
  });
});

describe("citations", () => {
  const exists = (n: number) => n >= 1 && n <= 20;
  it("finds single refs, groups and ranges, and drops refs that don't exist", () => {
    expect(parseCitations("Venue booked [4]. Invites [9, 12]; parking [15–17] and [99].", exists)).toEqual([
      { type: "text", text: "Venue booked " },
      { type: "ref", ref: 4 },
      { type: "text", text: ". Invites " },
      { type: "ref", ref: 9 },
      { type: "ref", ref: 12 },
      { type: "text", text: "; parking " },
      { type: "ref", ref: 15 },
      { type: "ref", ref: 16 },
      { type: "ref", ref: 17 },
      { type: "text", text: " and ." },
    ]);
  });
  it("leaves brackets that aren't refs alone", () => {
    expect(parseCitations("a [link](x) and [ ] stay", exists)).toEqual([{ type: "text", text: "a [link](x) and [ ] stay" }]);
  });
  it("strips citations for Send to chat", () => {
    expect(stripCitations("Booked [4].\n- Invites [9, 12]\n- Parking [15–17]")).toBe("Booked.\n- Invites\n- Parking");
  });
});
