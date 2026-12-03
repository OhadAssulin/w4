import { describe, expect, it } from "vitest";
import { reactorsOf, summarizeReactions } from "./reactions";
import type { Reaction } from "./types";

const me = "@me:w4";
const reactions: Reaction[] = [
  { key: "😂", count: 1, mine: false, myEventId: null, by: [{ userId: "@b:w4", name: "Bo" }] },
  { key: "👍", count: 2, mine: true, myEventId: "$r", by: [{ userId: "@a:w4", name: "Al" }, { userId: me, name: "Me" }] },
  { key: "🙏", count: 1, mine: false, myEventId: null, by: [{ userId: "@c:w4", name: "Cy" }] },
  { key: "😮", count: 1, mine: false, myEventId: null, by: [{ userId: "@d:w4", name: "Di" }] },
];

describe("reactions", () => {
  it("summarizes the top three emojis and the total", () => {
    const s = summarizeReactions(reactions);
    expect(s.top[0]).toBe("👍");
    expect(s.top).toHaveLength(3);
    expect(s.total).toBe(5);
    expect(s.mine).toBe("👍");
  });

  it("lists me first, then everyone else", () => {
    const all = reactorsOf(reactions, me);
    expect(all[0]).toMatchObject({ userId: me, key: "👍", mine: true });
    expect(all).toHaveLength(5);
    expect(reactorsOf(reactions, me, "😂").map((r) => r.name)).toEqual(["Bo"]);
  });
});
