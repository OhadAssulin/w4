import { describe, expect, it } from "vitest";
import { W4 } from "@w4/events";
import { agoLabel, appRevisionView, canUndo, changedDetail, changedLabel, UNDO_PENDING_MS, undoPending } from "../app-revisions";
import { due, REFRESH_MS } from "../agent-refresh";
import { refreshApp } from "../sidebar-apps";
import { abilityName, buildAbilities, newAbility } from "../../screens/store/developer-abilities";

const names = (u: string) => (u === "@ben:w4.local" ? "Ben" : u);

describe("changed apps", () => {
  const edit = { id: "$edit", ts: 1_000 };

  it("reads the revision on a card's edit", () => {
    const content = { [W4.REVISION_KEY]: { n: 2, from: 1, by: "@ben:w4.local", note: "Added a price filter" } };
    expect(appRevisionView(content, edit, names)).toEqual({ n: 2, from: 1, by: "@ben:w4.local", byName: "Ben", note: "Added a price filter", editId: "$edit", editedAt: 1_000 });
  });

  it("is nothing for a card never changed, or an edit without a revision", () => {
    expect(appRevisionView({}, null, names)).toBeNull();
    expect(appRevisionView({ body: "x" }, edit, names)).toBeNull();
  });

  it("says who changed it, when, and for whom", () => {
    const rev = appRevisionView({ [W4.REVISION_KEY]: { n: 2, from: 1, by: "@ben:w4.local", note: "Added a price filter" } }, edit, names)!;
    expect(changedLabel(rev, "Noa", 1_000 + 2 * 60_000)).toBe("Changed by Noa · 2 min ago");
    expect(changedDetail(rev)).toBe("for Ben: Added a price filter");
    const back = appRevisionView({ [W4.REVISION_KEY]: { n: 3, restores: 1, from: 0, note: "Put back" } }, edit, names)!;
    expect(changedLabel(back, "Noa", 1_000)).toBe("Put back by Noa · just now");
    expect(agoLabel(0, 3 * 3_600_000)).toBe("3 h ago");
    expect(agoLabel(0, 26 * 3_600_000)).toBe("yesterday");
  });

  it("offers Undo while there's a version to go back to", () => {
    expect(canUndo(appRevisionView({ [W4.REVISION_KEY]: { n: 1, from: 0 } }, edit, names)!)).toBe(true);
    expect(canUndo(appRevisionView({ [W4.REVISION_KEY]: { n: 4, restores: 0 } }, edit, names)!)).toBe(false);
    expect(canUndo(undefined)).toBe(false);
  });

  it("shows Undo as pending until the app changes or a minute passes", () => {
    const rev = appRevisionView({ [W4.REVISION_KEY]: { n: 2, from: 1 } }, edit, names)!;
    expect(undoPending({ at: 0, n: 2 }, rev, 10)).toBe(true);
    expect(undoPending({ at: 0, n: 2 }, { ...rev, n: 3 }, 10)).toBe(false);
    expect(undoPending({ at: 0, n: 2 }, rev, UNDO_PENDING_MS + 1)).toBe(false);
    expect(undoPending(undefined, rev, 10)).toBe(false);
  });

  it("updates a sidebar tab's stored title and icon", () => {
    const sidebar = { pinned: [], workspaces: {}, apps: [{ roomId: "!r", eventId: "$a", title: "Old", icon: "x", profile: "personal", openedAt: 1, lastActiveAt: 1 }] } as never;
    const next = refreshApp(sidebar, "$a", "New", "y");
    expect((next as { apps: { title: string; icon: string }[] }).apps[0]).toMatchObject({ title: "New", icon: "y" });
    expect(refreshApp(next, "$a", "New", "y")).toBe(next);
  });
});

describe("agents' listings", () => {
  it("are fetched once, again after 10 minutes, or at once when an agent joins", () => {
    const at = new Map([["@agent-noa:x", 1_000]]);
    expect(due("@agent-yael:x", at, 2_000)).toBe(true);
    expect(due("@agent-noa:x", at, 2_000)).toBe(false);
    expect(due("@agent-noa:x", at, 1_000 + REFRESH_MS)).toBe(true);
    expect(due("@agent-noa:x", at, 10_000, true)).toBe(true);
  });
});

describe("the developer form's abilities", () => {
  it("builds the listing's abilities", () => {
    const a = { ...newAbility(), name: "plan", description: " Plan a trip ", hint: "where, when" };
    expect(buildAbilities([a])).toEqual({ ok: true, abilities: [{ name: "plan", description: "Plan a trip", hint: "where, when" }] });
    expect(abilityName("Find Time!")).toBe("find-time-");
    expect(abilityName("1st try")).toBe("st-try");
  });

  it("explains what's wrong", () => {
    expect(buildAbilities([{ ...newAbility(), name: "", description: "x" }]).ok).toBe(false);
    expect(buildAbilities([{ ...newAbility(), name: "plan", description: "" }])).toEqual({ ok: false, message: '"plan": say in one line what it does.' });
    const dup = { ...newAbility(), name: "plan", description: "x" };
    expect(buildAbilities([dup, { ...dup, uid: "other" }])).toEqual({ ok: false, message: "Each ability needs its own name." });
  });
});
