import { describe, expect, it } from "vitest";
import { scrollAction } from "../timeline-scroll";

const ends = (first: string | null, last: string | null, lastIsMine = false) => ({ first, last, lastIsMine });

describe("scrollAction", () => {
  it("follows new messages while you're at the latest one", () => {
    expect(scrollAction({ atBottom: true, first: "a", last: "b" }, ends("a", "c"))).toBe("bottom");
  });

  it("keeps your place when older messages load above", () => {
    expect(scrollAction({ atBottom: false, first: "b", last: "z" }, ends("a", "z", true))).toBe("keep");
  });

  it("goes to the bottom when you send a message while scrolled up", () => {
    expect(scrollAction({ atBottom: false, first: "a", last: "b" }, ends("a", "mine-1", true))).toBe("bottom");
  });

  it("stays where you scrolled when the timeline updates and your message is still the last one", () => {
    // A sync, a reaction or an edit rebuilds the list without a new message: no jump.
    expect(scrollAction({ atBottom: false, first: "a", last: "mine-1" }, ends("a", "mine-1", true))).toBe("stay");
  });

  it("stays when someone else's message arrives while you're scrolled up", () => {
    expect(scrollAction({ atBottom: false, first: "a", last: "b" }, ends("a", "theirs", false))).toBe("stay");
  });
});
