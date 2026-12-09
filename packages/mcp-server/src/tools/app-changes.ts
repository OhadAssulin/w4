// Reading and changing apps in place (defined once in @w4/agent-sdk: get_app,
// revise_app), each taking the conversation's room_id. And publishing the
// agent's abilities, the "@<agent>:<ability>" entries of W4's @ menu.
import type { McpServer } from "@modelcontextprotocol/server";
import { appTools } from "@w4/agent-sdk";
import { AgentAbility, MAX_ABILITIES } from "@w4/events";
import { z } from "zod";
import type { Bridge } from "../bridge.js";
import { json, safely } from "./util.js";

export function registerAppChangeTools(server: McpServer, { agent }: Bridge): void {
  for (const t of appTools()) {
    server.registerTool(
      `w4_${t.name}`,
      { title: t.title, description: t.description, inputSchema: z.object({ room_id: z.string(), ...t.shape }) },
      safely(async ({ room_id, ...args }: { room_id: string } & Record<string, unknown>) => ({
        content: [{ type: "text" as const, text: await t.run(agent.room(room_id), args) }],
      })),
    );
  }

  server.registerTool(
    "w4_set_abilities",
    {
      title: "Publish your abilities",
      description:
        "What you're good at, offered in W4's @ menu as \"@<your name>:<ability>\" (e.g. shortlist, summary). Replaces the list in your Agent Store " +
        `listing (up to ${MAX_ABILITIES}). A message that invokes one comes to your inbox with \`ability\`: { name, text }, so you know the job at once.`,
      inputSchema: z.object({ abilities: z.array(AgentAbility).max(MAX_ABILITIES) }),
    },
    safely(async ({ abilities }) => {
      const published = await agent.platform.publishAbilities(abilities);
      for (const a of published.abilities) agent.ability(a);
      return json(published);
    }),
  );
}
