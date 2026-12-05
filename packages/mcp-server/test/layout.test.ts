// The layout tools as an MCP client sees them: listed with a room_id, and run
// against that room (here a stand-in room handle).
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import type { Bridge } from "../src/bridge.js";
import { createServer } from "../src/server.js";

function connect(room: Record<string, unknown>) {
  const rooms: string[] = [];
  const bridge = { agent: { room: (id: string) => (rooms.push(id), room) }, inbox: {} } as unknown as Bridge;
  const server = createServer(bridge);
  const client = new Client({ name: "test", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  return { rooms, ready: Promise.all([server.connect(a), client.connect(b)]).then(() => client) };
}

const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0]?.text ?? "");

describe("the MCP server's layout tools", () => {
  it("lists them with the conversation's room_id", async () => {
    const { ready } = connect({});
    const { tools } = await (await ready).listTools();
    const layout = tools.filter((t) => /layout|area|website/.test(t.name)).map((t) => t.name);
    expect(layout).toEqual(expect.arrayContaining(["w4_get_layout", "w4_add_website_to_layout", "w4_navigate_website", "w4_add_topic_to_layout", "w4_set_area_header", "w4_clear_layout"]));
    const add = tools.find((t) => t.name === "w4_add_website_to_layout");
    expect(add?.inputSchema.required).toEqual(expect.arrayContaining(["room_id", "url"]));
  });

  it("runs them in that room, and reports what the room refuses as a tool error", async () => {
    const room = {
      describeLayout: async () => ({ text: "- area main: the conversation", canEdit: true, areas: [] }),
      addWebsite: async () => {
        throw new Error("This agent may not change this room's layout.");
      },
    };
    const { rooms, ready } = connect(room);
    const client = await ready;
    expect(text(await client.callTool({ name: "w4_get_layout", arguments: { room_id: "!r" } }))).toContain("area main: the conversation");
    expect(rooms).toEqual(["!r"]);
    const refused = await client.callTool({ name: "w4_add_website_to_layout", arguments: { room_id: "!r", url: "https://example.com" } });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain("may not change this room's layout");
  });
});
