import { describe, expect, it } from "vitest";
import { editContent, normalizeSuggestions, textContent } from "../src/room/content.js";
import { markdownToHtml } from "../src/format/markdown.js";
import { buildHistory, type RawEvent } from "../src/matrix/history.js";
import { roomInfoFromState } from "../src/matrix/rooms.js";
import { StreamingReply } from "../src/room/streaming.js";
import { ownerFromInvite } from "../src/room/persona.js";

describe("markdownToHtml", () => {
  it("escapes HTML before formatting", () => {
    expect(markdownToHtml("<script>alert(1)</script> **hi**")).toBe("&lt;script&gt;alert(1)&lt;/script&gt; <strong>hi</strong>");
  });
  it("only links http(s) and mailto", () => {
    expect(markdownToHtml("[x](https://a.b) [y](javascript:alert(1))")).toBe('<a href="https://a.b">x</a> [y](javascript:alert(1))');
  });
  it("renders lists and paragraphs", () => {
    expect(markdownToHtml("Picks:\n\n- **Alder S**\n- Meridian T")).toBe("<p>Picks:</p><ul><li><strong>Alder S</strong></li><li>Meridian T</li></ul>");
  });
});

describe("textContent", () => {
  it("marks agent messages and adds suggestions", () => {
    const c = textContent("Hi **Maya**", { suggestions: ["Compare", { label: "Ask Maya", mention: "@maya:w4.local" }, "", "a", "b", "c"] });
    expect(c).toMatchObject({ msgtype: "m.text", body: "Hi **Maya**", "w4.agent": true, format: "org.matrix.custom.html", formatted_body: "Hi <strong>Maya</strong>" });
    expect((c["w4.suggestions"] as unknown[]).length).toBe(4);
  });
  it("keeps plain text plain and threads replies", () => {
    const c = textContent("ok", {}, { threadRoot: "$root", inReplyTo: "$ev" });
    expect(c.format).toBeUndefined();
    expect(c["m.relates_to"]).toEqual({ rel_type: "m.thread", event_id: "$root", is_falling_back: false, "m.in_reply_to": { event_id: "$ev" } });
  });
  it("builds m.replace edits", () => {
    const e = editContent("$1", "final", { suggestions: ["Next"] });
    expect(e["m.relates_to"]).toEqual({ rel_type: "m.replace", event_id: "$1" });
    expect(e["m.new_content"]).toMatchObject({ body: "final", "w4.suggestions": [{ label: "Next" }] });
  });
  it("normalizes suggestions", () => {
    expect(normalizeSuggestions([])).toBeUndefined();
  });
});

describe("buildHistory", () => {
  const ev = (id: string, ts: number, sender: string, content: Record<string, unknown>, type = "m.room.message"): RawEvent => ({ event_id: id, ts, origin_server_ts: ts, sender, type, content }) as RawEvent;
  it("orders messages, applies edits and labels apps", () => {
    const events = [
      ev("$3", 3, "@agent-scout:w4.local", { msgtype: "m.text", body: "* full", "m.new_content": { body: "full answer" }, "m.relates_to": { rel_type: "m.replace", event_id: "$2" } }),
      ev("$2", 2, "@agent-scout:w4.local", { msgtype: "m.text", body: "part…" }),
      ev("$1", 1, "@maya:w4.local", { msgtype: "m.text", body: "guitar?" }),
      ev("$4", 4, "@agent-scout:w4.local", { msgtype: "w4.app", body: "Guitar Studio", "w4.app": { instanceId: "i", title: "Guitar Studio", summary: "3 picks" } }),
      ev("$5", 5, "@maya:w4.local", { appEventId: "$4" }, "w4.app.call"),
    ];
    const h = buildHistory(events, "@agent-scout:w4.local", [{ userId: "@maya:w4.local", displayName: "Maya", isAgent: false }]);
    expect(h.map((x) => [x.senderName, x.kind, x.body])).toEqual([
      ["Maya", "text", "guitar?"],
      ["agent-scout", "text", "full answer"],
      ["agent-scout", "app", "Guitar Studio"],
    ]);
    expect(h[1]!.isMe).toBe(true);
    expect(h[1]!.isAgent).toBe(true);
  });
});

describe("roomInfoFromState", () => {
  const member = (id: string, name: string, membership = "join") => ({ type: "m.room.member", state_key: id, content: { membership, displayname: name } });
  it("reads per-agent state written by people (state key without '@') and prefers it", () => {
    const info = roomInfoFromState("!r", "@agent-scout:w4.local", [
      member("@maya:w4.local", "Maya"),
      member("@agent-scout:w4.local", "Scout"),
      { type: "w4.agent.mode", state_key: "agent-scout:w4.local", content: { mode: "active" } },
      { type: "w4.agent.mode", state_key: "@agent-scout:w4.local", content: { mode: "mention" } },
      { type: "w4.agent.capabilities", state_key: "agent-scout:w4.local", content: { capabilities: ["markets"] } },
    ]);
    expect(info).toMatchObject({ mode: "active", capabilities: ["markets"] });
  });
  it("derives direct rooms, agent flags, mode and capabilities", () => {
    const info = roomInfoFromState("!r", "@agent-scout:w4.local", [
      member("@maya:w4.local", "Maya"),
      member("@agent-scout:w4.local", "Scout"),
      member("@gone:w4.local", "Gone", "leave"),
      { type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } },
      { type: "w4.agent.mode", state_key: "@agent-scout:w4.local", content: { mode: "active" } },
      { type: "w4.agent.capabilities", state_key: "@agent-scout:w4.local", content: { capabilities: ["price-history"] } },
      { type: "w4.agent.mode", state_key: "@agent-other:w4.local", content: { mode: "mention" } },
    ]);
    expect(info).toMatchObject({ isDirect: true, isEncrypted: true, name: "Maya", mode: "active", capabilities: ["price-history"] });
    expect(info.members.find((m) => m.userId === "@agent-scout:w4.local")!.isAgent).toBe(true);
  });
});

describe("StreamingReply", () => {
  it("sends short answers once, unedited", async () => {
    const calls: string[] = [];
    const poster = { reply: async (t: string) => (calls.push(`reply:${t}`), "$1"), edit: async (_: string, t: string) => (calls.push(`edit:${t}`), "$2") };
    const s = new StreamingReply(poster, { firstAfterMs: 50, minChars: 5 });
    s.update("Hi");
    expect(await s.finish("Hi there")).toBe("$1");
    expect(calls).toEqual(["reply:Hi there"]);
  });
  it("posts early and finishes with an edit for long answers", async () => {
    const calls: string[] = [];
    const poster = { reply: async (t: string) => (calls.push(`reply:${t}`), "$1"), edit: async (_: string, t: string) => (calls.push(`edit:${t}`), "$2") };
    const s = new StreamingReply(poster, { firstAfterMs: 0, minChars: 3, editEveryMs: 0 });
    s.update("Hello world");
    await new Promise((r) => setTimeout(r, 5));
    expect(await s.finish("Hello world, done.")).toBe("$1");
    expect(calls[0]).toBe("reply:Hello world …");
    expect(calls.at(-1)).toBe("edit:Hello world, done.");
  });
});

describe("prepareApp", () => {
  it("puts an app where its agent chose: the side panel unless it asks for inline", async () => {
    const { prepareApp } = await import("../src/apps/cards.js");
    const html = { html: "<p>hi</p>", title: "Glance" };
    expect(prepareApp(html, "@agent-haring:w4.local", []).card.displayMode).toBe("panel");
    expect(prepareApp({ ...html, displayMode: "inline" }, "@agent-haring:w4.local", []).card.displayMode).toBe("inline");
  });
});

describe("ownerState", () => {
  it("records whose agent it is and only what they chose", async () => {
    const { ownerState } = await import("../src/room/persona.js");
    expect(ownerState("@ohad:w4.local", { name: "Leo", gender: "male" }, "haring")).toEqual({ owner: "@ohad:w4.local", agentId: "haring", name: "Leo", gender: "male" });
    expect(ownerState("@ohad:w4.local", {}, null)).toEqual({ owner: "@ohad:w4.local" });
  });
});

describe("roomInfoFromState: the owner", () => {
  it("trusts only what the agent wrote about itself", () => {
    const me = "@agent-haring:w4.local";
    const own = { type: "w4.agent.owner", state_key: me, sender: me, content: { owner: "@ohad:w4.local", name: "Leo" } };
    expect(roomInfoFromState("!r", me, [own]).owner).toEqual({ userId: "@ohad:w4.local", name: "Leo" });
    const forged = { ...own, sender: "@mallory:w4.local" };
    expect(roomInfoFromState("!r", me, [forged]).owner).toBeUndefined();
  });
});

describe("ownerFromInvite", () => {
  const delegation = { agent: "@agent-yael:w4.test", onBehalfOf: "@alex:w4.test", onBehalfOfName: "Alex" };
  it("is whoever invited it", () => {
    expect(ownerFromInvite("@alex:w4.test", null)).toBe("@alex:w4.test");
    expect(ownerFromInvite("@maya:w4.test", delegation)).toBe("@maya:w4.test");
  });
  it("is the person an agent started the room for, when that agent brings it in", () => {
    expect(ownerFromInvite("@agent-yael:w4.test", delegation)).toBe("@alex:w4.test");
  });
  it("isn't someone another agent claims to act for", () => {
    expect(ownerFromInvite("@agent-omer:w4.test", delegation)).toBe("@agent-omer:w4.test");
  });
});
