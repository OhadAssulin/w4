import { describe, expect, it } from "vitest";
import { deviceLabel, draftToApply, HANDOFF_FRESH_MS, mergeApps, pinnedSitesOf, shouldOffer, sitesToApply, unionSites } from "../continuity/sync-model";

const site = (url: string, workspace = "personal") => ({ url, title: url, workspace });

describe("apps follow you", () => {
  it("first sync: the account's placements win, this device's extra moves and saves are kept", () => {
    const remote = { places: { $a: "inline" as const }, saved: [{ roomId: "!r", appEventId: "$a", title: "Feed", icon: "palette" }] };
    const local = { places: { $a: "panel" as const, $b: "inline" as const }, saved: [{ roomId: "!r", appEventId: "$b", title: "Papers", icon: "palette" }] };
    const merged = mergeApps(remote, local);
    expect(merged.places).toEqual({ $a: "inline", $b: "inline" });
    expect(merged.saved.map((s) => s.appEventId)).toEqual(["$a", "$b"]);
  });
});

describe("pinned websites follow you", () => {
  it("lists this device's pinned sites, where they were pinned", () => {
    const tabs = [
      { pinned: true, pinnedUrl: "https://a.com/", url: "https://a.com/deep", title: "A", workspace: "work" },
      { pinned: false, pinnedUrl: null, url: "https://b.com/", title: "B", workspace: "personal" },
      { pinned: true, pinnedUrl: null, url: "about:blank", title: "x", workspace: "personal" },
    ];
    expect(pinnedSitesOf(tabs)).toEqual([{ url: "https://a.com/", title: "A", workspace: "work" }]);
  });

  it("adds what another device pinned and removes what it unpinned, keeping a pin made here meanwhile", () => {
    const base = [site("https://a.com/"), site("https://b.com/")];
    const remote = [site("https://a.com/"), site("https://c.com/")]; // b unpinned there, c pinned there
    const local = [site("https://a.com/"), site("https://b.com/"), site("https://d.com/")]; // d pinned here
    const { add, remove } = sitesToApply(base, remote, local);
    expect(add.map((s) => s.url)).toEqual(["https://c.com/"]);
    expect(remove.map((s) => s.url)).toEqual(["https://b.com/"]);
    expect(unionSites(remote, local, remove).map((s) => s.url)).toEqual(["https://a.com/", "https://c.com/", "https://d.com/"]);
  });

  it("a new device takes every pinned site and removes nothing", () => {
    const { add, remove } = sitesToApply(null, [site("https://a.com/"), site("https://a.com/", "work")], []);
    expect(add).toHaveLength(2);
    expect(remove).toEqual([]);
  });
});

describe("handoff: pick up where you left off", () => {
  const now = Date.UTC(2026, 11, 4, 12);
  const offer = { roomId: "!haring", draft: "and the budget?", ts: now - 60_000, platform: "darwin" };

  it("offers the other device's conversation when it's newer and elsewhere", () => {
    expect(shouldOffer(offer, { roomId: null, lastActivity: now - 3_600_000, now })).toBe(true);
    expect(shouldOffer(offer, { roomId: "!haring", lastActivity: 0, now })).toBe(false);
    expect(shouldOffer(offer, { roomId: null, lastActivity: now, now })).toBe(false);
    expect(shouldOffer({ ...offer, ts: now - HANDOFF_FRESH_MS - 1 }, { roomId: null, lastActivity: 0, now })).toBe(false);
    expect(shouldOffer({ ...offer, roomId: null }, { roomId: null, lastActivity: 0, now })).toBe(false);
  });

  it("names the device", () => {
    expect(deviceLabel("ios")).toBe("your iPhone");
    expect(deviceLabel("android")).toBe("your Android phone");
    expect(deviceLabel("darwin")).toBe("your Mac");
    expect(deviceLabel("beos")).toBe("your other device");
  });

  it("takes the other device's draft unless you typed something else here", () => {
    expect(draftToApply("hello", "", undefined)).toBe("hello");
    expect(draftToApply("hello there", "hello", "hello")).toBe("hello there");
    // Sent over there: cleared here too, if this device hadn't changed it.
    expect(draftToApply("", "hello", "hello")).toBe("");
    // Typed here since: this device's text stays.
    expect(draftToApply("hello", "my own words", "hi")).toBeUndefined();
    expect(draftToApply("same", "same", undefined)).toBeUndefined();
    // This device sent "what about the budget?", the other edited it: the edit wins here.
    expect(draftToApply("and show me the dashboard", "what about the budget?", "what about the budget?")).toBe("and show me the dashboard");
  });
});
