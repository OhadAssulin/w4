import { describe, expect, it } from "vitest";
import { AgentManifest, W4, abilityState, type AgentRecord, type RoomLayout } from "@w4/events";
import { allocate, filterAt, flatten, fold, labelOf, matchScore, tokenOf, type AbilityCandidate, type AppCandidate } from "../at-menu";
import { keptOnEdit, markdownWithPills, resolveRefs } from "../at-refs";
import { appPickLine, placeLabel, roomAbilities, roomApps } from "../at-menu-sources";
import { activeMention, insertMention } from "../mentions";
import type { AppItem, MemberSummary } from "../types";

const noaId = "@agent-noa:w4.local";
const yaelId = "@agent-yael:w4.local";
const room = "!room:w4.local";

const app = (patch: Partial<AppCandidate>): AppCandidate => ({ kind: "app", eventId: "$a", title: "Hotel shortlist", icon: "hotel", agent: noaId, agentName: "Noa", place: "panel", agentLeft: false, ts: 1, ...patch });
const ability = (agentName: string, name: string, patch: Partial<AbilityCandidate> = {}): AbilityCandidate => ({ kind: "ability", agent: agentName === "Noa" ? noaId : yaelId, agentName, name, description: `${name} things`, ...patch });

const maya = { userId: "@maya:w4.local", name: "Maya", isAgent: false };
const shira = { userId: "@shira:w4.local", name: "Shira Cohen", isAgent: false };
const noa = { userId: noaId, name: "Noa", isAgent: true };

const all = {
  members: [maya, shira, noa],
  apps: [app({}), app({ eventId: "$b", title: "Shared shopping list", agent: yaelId, agentName: "Yael", place: "inline" })],
  abilities: [ability("Noa", "shortlist"), ability("Noa", "deal"), ability("Yael", "vote"), ability("Yael", "recap")],
};

describe("the @ menu filter", () => {
  it("folds case and accents and ranks starts-with, then word starts, then contains", () => {
    expect(fold("Café ÉLAN")).toBe("cafe elan");
    expect(matchScore("Hotel shortlist", "hot")).toBe(3);
    expect(matchScore("Hotel shortlist", "short")).toBe(2);
    expect(matchScore("Hotel shortlist", "list")).toBe(1);
    expect(matchScore("Hotel shortlist", "xyz")).toBe(0);
  });

  it("finds rows in every group by contains", () => {
    const g = filterAt(all, "sh", { allowAbility: true });
    expect(g.members.map((m) => m.name)).toEqual(["Shira Cohen"]);
    // "Shared…" starts with it; "Hotel shortlist" has a word that does.
    expect(g.apps.map((a) => a.title)).toEqual(["Shared shopping list", "Hotel shortlist"]);
    expect(g.abilities.map(labelOf)).toEqual(["Noa:shortlist"]);
  });

  it("splits at the colon: the agent part, then the ability part, abilities only", () => {
    expect(filterAt(all, "noa:", { allowAbility: true })).toEqual({ members: [], apps: [], abilities: [all.abilities[0], all.abilities[1]] });
    expect(filterAt(all, ":re", { allowAbility: true }).abilities.map(labelOf)).toEqual(["Yael:recap"]);
    expect(filterAt(all, "ya:vo", { allowAbility: true }).abilities.map(labelOf)).toEqual(["Yael:vote"]);
  });

  it("finds an ability by the agent's name or the name you gave it", () => {
    const renamed = { ...all, abilities: [ability("Noa", "deal", { agentLabel: "Sis" })] };
    expect(filterAt(renamed, "sis", { allowAbility: true }).abilities).toHaveLength(1);
    expect(labelOf(renamed.abilities[0]!)).toBe("Sis:deal");
    expect(tokenOf(renamed.abilities[0]!)).toBe("@Noa:deal");
  });

  it("offers no ability once the message has one", () => {
    expect(filterAt(all, "", { allowAbility: false }).abilities).toEqual([]);
  });

  it("limits rows: 4, 3 and 3 with nothing typed; 8 with a query, every group kept", () => {
    const many = {
      members: Array.from({ length: 9 }, (_, i) => ({ userId: `@s${i}:x`, name: `Sam ${i}`, isAgent: false })),
      apps: Array.from({ length: 9 }, (_, i) => app({ eventId: `$s${i}`, title: `Sam app ${i}` })),
      abilities: Array.from({ length: 9 }, (_, i) => ability("Noa", `sam${i}`)),
    };
    const empty = filterAt(many, "", { allowAbility: true });
    expect([empty.members.length, empty.apps.length, empty.abilities.length]).toEqual([4, 3, 3]);
    const typed = filterAt(many, "sam", { allowAbility: true });
    expect(flatten(typed)).toHaveLength(8);
    expect(typed.abilities.length).toBeGreaterThanOrEqual(2);
    expect(allocate([1, 0, 9])).toEqual([1, 0, 7]);
    expect(allocate([9, 9, 9], 8, 2)).toEqual([4, 2, 2]);
  });

  it("detects @queries with a colon and inserts each kind's token", () => {
    expect(activeMention("hi @noa:sh", 10)).toEqual({ query: "noa:sh", start: 3 });
    const q = activeMention("@ho", 3)!;
    expect(insertMention("@ho", q, app({})).text).toBe("@Hotel shortlist ");
    expect(insertMention("@no", activeMention("@no", 3)!, ability("Noa", "shortlist")).text).toBe("@Noa:shortlist ");
  });
});

describe("what a message sends", () => {
  it("mentions the apps' and the ability's agents, with w4.refs and pills", () => {
    const text = "@Noa:shortlist @Hotel shortlist more by the sea, @Maya?";
    const r = resolveRefs(text, [ability("Noa", "shortlist"), app({}), maya], room);
    expect(r.userIds).toEqual([noaId, "@maya:w4.local"]);
    expect(r.refs).toEqual({ apps: [{ eventId: "$a", title: "Hotel shortlist", agent: noaId }], ability: { agent: noaId, name: "shortlist" } });
    expect(r.html).toContain(`<a href="https://matrix.to/#/${encodeURIComponent(room)}/%24a" data-w4-app="$a">Hotel shortlist</a>`);
    expect(r.html).toContain(`data-w4-ability="shortlist">Noa:shortlist</a>`);
  });

  it("drops picks whose text was deleted, and keeps one ability", () => {
    expect(resolveRefs("just text", [app({})], room)).toEqual({ userIds: [], html: null, refs: null, present: [] });
    const r = resolveRefs("@Noa:shortlist and @Noa:deal", [ability("Noa", "shortlist"), ability("Noa", "deal")], room);
    expect(r.refs?.ability).toEqual({ agent: noaId, name: "shortlist" });
  });

  it("an app whose agent isn't known yet is a pill but not a ref", () => {
    const r = resolveRefs("@Hotel shortlist", [app({ agent: null, agentName: null })], room);
    expect(r.refs).toBeNull();
    expect(r.html).toContain("data-w4-app");
  });

  it("keeps pills through markdown", () => {
    const text = "**Please** look at @Hotel shortlist";
    const r = resolveRefs(text, [app({})], room);
    // The renderer stands in for marked + DOMPurify (no DOM here).
    const html = markdownWithPills(text, r.present, room, (md) => `<p>${md.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p>`);
    expect(html).toContain("<strong>Please</strong>");
    expect(html).toContain('data-w4-app="$a">Hotel shortlist</a>');
  });

  it("an edit keeps refs still in its text", () => {
    const original = { userIds: [noaId], refs: { apps: [{ eventId: "$a", title: "Hotel shortlist", agent: noaId }], ability: { agent: noaId, name: "deal" } } };
    const kept = keptOnEdit("@Hotel shortlist cheaper", original, resolveRefs("@Hotel shortlist cheaper", [], room));
    expect(kept).toEqual({ userIds: [noaId], refs: { apps: original.refs.apps } });
    expect(keptOnEdit("@Noa:deal x", original, resolveRefs("@Noa:deal x", [], room)).refs?.ability).toEqual({ agent: noaId, name: "deal" });
  });

  it("uses the shared key", () => {
    expect(W4.REFS_KEY).toBe("w4.refs");
  });
});

const member = (userId: string, name: string, patch: Partial<MemberSummary> = {}): MemberSummary => ({ userId, name, avatarUrl: null, isAgent: userId.includes("agent-"), membership: "join", powerLevel: 0, ...patch });
const item = (id: string, ts: number, senderId: string, displayMode: "panel" | "inline" = "panel"): AppItem =>
  ({ kind: "app", id, key: id, senderId, senderName: senderId.includes("noa") ? "Noa" : "Yael", senderAvatar: null, isAgent: true, isMine: false, ts, status: "sent", reactions: [], suggestions: [], card: { instanceId: id, title: `App ${id}`, summary: "", icon: "x", resource: { uri: "ui://x", mimeType: "text/html" }, toolInput: {}, displayMode } }) as AppItem;

describe("the menu's sources", () => {
  const members = [member(noaId, "Noa"), member(yaelId, "Yael", { membership: "leave" })];

  it("lists the room's apps newest first, with where they live, and stored copies not loaded", () => {
    const layout = { version: 1 as const, rev: 1, root: { type: "split" as const, dir: "row" as const, sizes: [500, 500], children: [{ type: "area" as const, id: "c", kind: "chat" as const }, { type: "area" as const, id: "a", kind: "app" as const, ref: "$2" }] } } as unknown as RoomLayout;
    const list = roomApps({ apps: [item("$1", 1, noaId, "inline"), item("$2", 2, yaelId)], layout, places: {}, stored: [{ eventId: "$1", title: "x", icon: "y" }, { eventId: "$old", title: "Old one", icon: "z" }], members });
    expect(list.map((a) => [a.eventId, a.place, a.agentLeft])).toEqual([
      ["$2", "layout", true],
      ["$1", "inline", false],
      ["$old", null, false],
    ]);
    expect(list[2]?.agent).toBeNull();
    expect(placeLabel("panel")).toBe("in your side panel");
  });

  it("lists the abilities of joined agents from their listings", () => {
    const rec = AgentManifest.parse({ id: "noa", name: "Assistant", tagline: "x", publisher: { name: "p" }, runtime: { type: "sdk" }, abilities: [{ name: "shortlist", description: "Shortlist", hint: "what" }] }) as AgentRecord;
    const list = roomAbilities([member(noaId, "Sam", { realName: "Noa" }), member(yaelId, "Yael", { membership: "leave" })], (mxid) => (mxid === noaId ? rec : rec));
    expect(list).toEqual([{ kind: "ability", agent: noaId, agentName: "Noa", agentLabel: "Sam", name: "shortlist", description: "Shortlist", hint: "what", agentId: "noa" }]);
  });

  it("leaves out abilities you switched off, and prices paid ones you haven't accepted", () => {
    const rec = AgentManifest.parse({
      id: "noa",
      name: "Assistant",
      tagline: "x",
      publisher: { name: "p" },
      runtime: { type: "sdk" },
      abilities: [
        { name: "shortlist", description: "Shortlist" },
        { name: "check", description: "Check a claim" },
        { name: "deep", description: "Deep research", pricing: { type: "usage", amount: 50, unit: "use" } },
      ],
    }) as AgentRecord;
    const choices = { check: { enabled: false, plan: null, uses: 0 } };
    const list = roomAbilities([member(noaId, "Noa")], () => rec, (_agent, a) => abilityState(a, choices[a.name as keyof typeof choices]));
    expect(list.map((a) => [a.name, a.needsPurchase ?? false, a.priceLabel ?? ""])).toEqual([
      ["shortlist", false, ""],
      ["deep", true, "$0.50 per use"],
    ]);
  });

  it("says who will change a picked app, or that nobody can", () => {
    expect(appPickLine([app({})], new Set())).toBe("Noa made Hotel shortlist and will change it");
    expect(appPickLine([app({})], new Set([noaId]))).toBeNull();
    expect(appPickLine([app({ agentLeft: true })], new Set())).toBe("Noa left, so nobody can change Hotel shortlist");
    expect(appPickLine([], new Set())).toBeNull();
  });
});

describe("the developer's abilities editor", () => {
  it("builds prices, reads them back, and wants an amount for paid ones", async () => {
    const { abilityDrafts, buildAbilities, newAbility } = await import("../../screens/store/developer-abilities");
    const free = { ...newAbility(), name: "shortlist", description: "Shortlist" };
    const paid = { ...newAbility(), name: "deep", description: "Deep research", priceType: "usage" as const, price: "0.50" };
    const built = buildAbilities([free, paid]);
    expect(built.ok && built.abilities.map((a) => a.pricing && { type: a.pricing.type, amount: a.pricing.amount, unit: a.pricing.unit })).toEqual([undefined, { type: "usage", amount: 50, unit: "use" }]);
    expect(built.ok && abilityDrafts(built.abilities).map((d) => [d.priceType, d.price])).toEqual([["free", ""], ["usage", "0.5"]]);
    expect(buildAbilities([{ ...paid, price: "" }])).toMatchObject({ ok: false, message: expect.stringContaining("price above zero") });
  });
});
