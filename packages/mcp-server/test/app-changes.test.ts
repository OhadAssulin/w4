// Changing apps in place and publishing abilities, as an MCP client sees them.
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import type { Bridge } from "../src/bridge.js";
import { createServer } from "../src/server.js";

function connect(room: Record<string, unknown>, platform: Record<string, unknown> = {}) {
  const rooms: string[] = [];
  const declared: unknown[] = [];
  const agent = { room: (id: string) => (rooms.push(id), room), platform, ability: (a: unknown) => void declared.push(a) };
  const server = createServer({ agent, inbox: {} } as unknown as Bridge);
  const client = new Client({ name: "test", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  return { rooms, declared, ready: Promise.all([server.connect(a), client.connect(b)]).then(() => client) };
}

const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0]?.text ?? "");

describe("the MCP server's app change tools", () => {
  it("lists get_app, revise_app and set_abilities", async () => {
    const { ready } = connect({});
    const { tools } = await (await ready).listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["w4_get_app", "w4_revise_app", "w4_set_abilities"]));
    expect(tools.find((t) => t.name === "w4_revise_app")?.inputSchema.required).toEqual(expect.arrayContaining(["room_id", "appEventId", "note"]));
  });

  it("changes an app in that room, and reports a refusal as a tool error", async () => {
    const changes: unknown[] = [];
    const room = {
      reviseApp: async (id: string, change: unknown) => {
        if (id === "$theirs") throw new Error("Only the agent that made an app can change it.");
        changes.push({ id, change });
        return { eventId: "$e", revision: { n: 1, from: 0, note: "Bigger" }, title: "Counter", stateChanged: false };
      },
    };
    const { rooms, ready } = connect(room);
    const client = await ready;
    const ok = await client.callTool({ name: "w4_revise_app", arguments: { room_id: "!r", appEventId: "$mine", note: "Bigger", html: "<main>v2</main>" } });
    expect(text(ok)).toContain('Changed "Counter" in place');
    expect(changes).toEqual([{ id: "$mine", change: { note: "Bigger", html: "<main>v2</main>" } }]);
    expect(rooms).toEqual(["!r"]);
    const refused = await client.callTool({ name: "w4_revise_app", arguments: { room_id: "!r", appEventId: "$theirs", note: "x" } });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain("Only the agent that made an app can change it.");
  });

  it("publishes abilities to the listing and declares them", async () => {
    const sent: unknown[] = [];
    const platform = { publishAbilities: async (abilities: unknown[]) => (sent.push(abilities), { abilities, updatedAt: "now" }) };
    const { declared, ready } = connect({}, platform);
    const client = await ready;
    const abilities = [{ name: "shortlist", description: "Shortlist 3–5 options" }];
    const res = await client.callTool({ name: "w4_set_abilities", arguments: { abilities } });
    expect(res.isError).toBeFalsy();
    expect(sent).toEqual([abilities]);
    expect(declared).toEqual(abilities);
    const bad = await client.callTool({ name: "w4_set_abilities", arguments: { abilities: [{ name: "Bad Name", description: "x" }] } });
    expect(bad.isError).toBe(true);
  });
});
