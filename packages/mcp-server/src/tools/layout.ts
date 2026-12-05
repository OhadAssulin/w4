// Room layout tools (defined once in @w4/agent-sdk): split a conversation into
// areas everyone sees (the conversation, topics, apps, websites everyone follows).
// Here each takes the conversation's room_id.
import type { McpServer } from "@modelcontextprotocol/server";
import { layoutTools } from "@w4/agent-sdk";
import { z } from "zod";
import type { Bridge } from "../bridge.js";
import { safely } from "./util.js";

export function registerLayoutTools(server: McpServer, { agent }: Bridge): void {
  for (const t of layoutTools()) {
    server.registerTool(
      `w4_${t.name}`,
      { title: t.title, description: t.description, inputSchema: z.object({ room_id: z.string(), ...t.shape }) },
      safely(async ({ room_id, ...args }: { room_id: string } & Record<string, unknown>) => ({
        content: [{ type: "text" as const, text: await t.run(agent.room(room_id), args) }],
      })),
    );
  }
}
