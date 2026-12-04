import { describe, expect, it } from "vitest";
import { composerScope } from "../../components/conversation/composer-bus";
import { splitThreads } from "../timeline-model";
import { msg } from "./fixtures";

describe("threads", () => {
  it("take replies out of the conversation and summarise them on the message they hang off", () => {
    const root = msg({ id: "$root", body: "Dinner Friday?" });
    const other = msg({ id: "$other", body: "Unrelated" });
    const r1 = msg({ id: "$r1", threadRoot: "$root", senderId: "@ben:w4", senderName: "Ben", ts: 1000 });
    const r2 = msg({ id: "$r2", threadRoot: "$root", senderId: "@agent-yael:w4", senderName: "Yael", isAgent: true, ts: 2000 });
    const r3 = msg({ id: "$r3", threadRoot: "$root", senderId: "@ben:w4", senderName: "Ben", ts: 3000 });
    const { items, threads } = splitThreads([root, r1, other, r2, r3]);
    expect(items.map((i) => i.id)).toEqual(["$root", "$other"]);
    expect(threads.$root?.map((i) => i.id)).toEqual(["$r1", "$r2", "$r3"]);
    expect(items[0]?.thread).toEqual({
      count: 3,
      lastTs: 3000,
      participants: [
        { userId: "@ben:w4", name: "Ben", avatarUrl: null, isAgent: false },
        { userId: "@agent-yael:w4", name: "Yael", avatarUrl: null, isAgent: true },
      ],
    });
    expect(items[1]?.thread).toBeUndefined();
  });

  it("keep replies whose message isn't loaded yet, ready for when it is", () => {
    const { items, threads } = splitThreads([msg({ id: "$r", threadRoot: "$gone" })]);
    expect(items).toEqual([]);
    expect(threads.$gone).toHaveLength(1);
  });

  it("give each thread its own composer (drafts, replies, edits)", () => {
    expect(composerScope("!room")).toBe("!room");
    expect(composerScope("!room", "$root")).toBe("!room#thread:$root");
  });
});
