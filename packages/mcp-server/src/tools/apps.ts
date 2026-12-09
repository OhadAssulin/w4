// Tools for interactive apps: templates, custom HTML, shared state.
import type { McpServer } from "@modelcontextprotocol/server";
import { APP_AUTHORING_GUIDE, TEMPLATE_NAMES } from "@w4/app-kit";
import { z } from "zod";
import type { Bridge } from "../bridge.js";
import { json, safely } from "./util.js";

const CreateApp = z.object({
  room_id: z.string(),
  title: z.string().min(1).max(60),
  summary: z.string().max(140).optional(),
  icon: z.string().optional().describe("Lucide icon name, e.g. 'guitar', 'calendar', 'list-checks'"),
  template: z.enum(TEMPLATE_NAMES).optional().describe("Ready-made app: shortlist, poll, briefing or form. Use with `data`."),
  data: z.record(z.string(), z.unknown()).optional().describe("Template data (see w4_app_guide for the shapes)."),
  html: z.string().optional().describe("Your own app (HTML/CSS/JS). The W4 app kit and window.w4 are injected."),
  state: z.record(z.string(), z.unknown()).optional().describe("Initial shared state for a custom HTML app."),
});

export function registerAppTools(server: McpServer, { agent }: Bridge): void {
  server.registerTool(
    "w4_app_guide",
    {
      title: "How to build apps",
      description: "The W4 app authoring guide: templates and their data shapes, CSS components, and the window.w4 API for shared state.",
      inputSchema: z.object({}),
    },
    async () => ({ content: [{ type: "text", text: APP_AUTHORING_GUIDE }] }),
  );

  server.registerTool(
    "w4_create_app",
    {
      title: "Create app",
      description:
        "Post an interactive app everyone in the conversation can use together (comparisons, polls, plans, dashboards). " +
        "Give either `template` + `data` (fast, polished) or `html` (+ optional `state`). Read w4_app_guide first.",
      inputSchema: CreateApp,
    },
    safely(async (a) => {
      const room = agent.room(a.room_id);
      const meta = { title: a.title, summary: a.summary, icon: a.icon };
      if (a.template) return json(await room.sendApp({ template: a.template, data: a.data ?? {}, ...meta }));
      if (a.html) return json(await room.sendApp({ html: a.html, state: a.state, ...meta, title: a.title }));
      throw new Error("Provide either `template` (+ `data`) or `html`.");
    }),
  );

  server.registerTool(
    "w4_get_app_state",
    {
      title: "Get app state",
      description: "Current shared state of an app (votes, picks, filters…), with its version.",
      inputSchema: z.object({ room_id: z.string(), app_event_id: z.string() }),
    },
    safely(async ({ room_id, app_event_id }) => json(await agent.room(room_id).getAppState(app_event_id))),
  );

  server.registerTool(
    "w4_update_app",
    {
      title: "Update app",
      description: "Merge a patch into an app's shared state; every participant's copy updates live. null deletes a key.",
      inputSchema: z.object({
        room_id: z.string(),
        app_event_id: z.string(),
        patch: z.record(z.string(), z.unknown()),
        description: z.string().optional(),
      }),
    },
    safely(async ({ room_id, app_event_id, patch, description }) =>
      json(await agent.room(room_id).updateApp(app_event_id, patch, { description })),
    ),
  );
}
