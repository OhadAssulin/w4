// Room layout tools for an agent's model, defined once and served by any runtime:
// the crew (Claude Agent SDK, in-process MCP), the gateway's hosted agents and
// the W4 MCP server (which adds a room id). Each runs against one room handle
// and answers with text the model reads. See docs/plan/room-layouts.md.
import { z } from "zod";
import type { RoomHandle } from "../room/handle.js";

export interface LayoutTool {
  /** Without a prefix: runtimes add theirs (the MCP server's "w4_"). */
  name: string;
  title: string;
  description: string;
  /** The arguments, as a zod shape (z.object(shape) for JSON Schema). */
  shape: z.ZodRawShape;
  run(h: RoomHandle, args: Record<string, unknown>): Promise<string>;
}

/** For a system prompt: what the layout is and how to use these tools. */
export const LAYOUT_TOOLS_GUIDE = `Room layout: a conversation can be split into areas everyone in it sees the same way: the conversation, topics (named threads), apps and websites everyone follows. Call get_layout first: it lists each area's id and what it shows. Split a conversation only when someone asks or agrees; afterwards, place what you make (an app, a page) beside the others. You need the permission ("Can edit the layout" in the members list): if a tool says you don't have it, ask someone who manages the room to give it to you.`;

function define<S extends z.ZodRawShape>(def: { name: string; title: string; description: string; shape: S; run: (h: RoomHandle, a: z.infer<z.ZodObject<S>>) => Promise<string> }): LayoutTool {
  const parser = z.object(def.shape);
  return { ...def, run: async (h, args) => def.run(h, parser.parse(args)) };
}

const AreaId = z.string().min(1).max(40).describe("An area's id, from get_layout.");
const Place = {
  beside: AreaId.optional().describe("Put it next to this area; default: beside the others."),
  dir: z.enum(["row", "column"]).optional().describe("With beside: 'row' to its right, 'column' below it."),
  header: z.boolean().optional().describe("false: no header (its name, a website's address bar), all content. Default: shown."),
  create: z.boolean().optional().describe("Start a layout if the room has none (the conversation, with this beside it). Default true."),
};
const placeOpts = (a: { beside?: string; dir?: "row" | "column"; header?: boolean; create?: boolean }) => ({
  ...(a.beside ? { beside: a.beside } : {}),
  ...(a.dir ? { dir: a.dir } : {}),
  ...(a.header === false ? { header: false } : {}),
  create: a.create ?? true,
});
const after = async (h: RoomHandle, done: string) => `${done}\n\nThe layout now:\n${(await h.describeLayout()).text}`;

export function layoutTools(): LayoutTool[] {
  return [
    define({
      name: "get_layout",
      title: "See the layout",
      description: "The room's layout: each area's id, what it shows (the conversation, a topic, an app, a website), where, and whether you may change it.",
      shape: {},
      run: async (h) => {
        const d = await h.describeLayout();
        return `${d.text}\n\n${d.canEdit ? "You may change the layout." : "You may not change the layout (someone who manages the room can allow it)."}`;
      },
    }),
    define({
      name: "add_website_to_layout",
      title: "Add a website",
      description: "Show a website in an area of its own. Everyone in the room sees the same page; you (and other editors) move it with navigate_website.",
      shape: { url: z.string().max(4096).describe("http(s) address."), title: z.string().max(200).optional(), ...Place },
      run: async (h, a) => after(h, `Added the website as area ${await h.addWebsite(a.url, { ...placeOpts(a), ...(a.title ? { title: a.title } : {}) })}.`),
    }),
    define({
      name: "navigate_website",
      title: "Show a page",
      description: "Take an area to a web page: a website area moves there (everyone's view follows); another area becomes that website.",
      shape: { areaId: AreaId, url: z.string().max(4096), title: z.string().max(200).optional() },
      run: async (h, a) => (await h.navigateWebsite(a.areaId, a.url, a.title), after(h, `Area ${a.areaId} shows ${a.url}.`)),
    }),
    define({
      name: "add_topic_to_layout",
      title: "Add a topic",
      description: "Start a topic (a named thread of this room, e.g. 'Budget') in an area of its own.",
      shape: { title: z.string().min(1).max(60), ...Place },
      run: async (h, a) => {
        const { areaId, topicEventId } = await h.addTopic(a.title, placeOpts(a));
        return after(h, `Started topic "${a.title}" (topicEventId ${topicEventId}) in area ${areaId}.`);
      },
    }),
    define({
      name: "add_app_to_layout",
      title: "Add an app",
      description: "Put one of the room's apps (its appEventId, e.g. from create_app) in an area of its own.",
      shape: { appEventId: z.string().min(1).max(255), ...Place },
      run: async (h, a) => {
        const id = await h.placeInLayout({ kind: "app", ref: a.appEventId }, placeOpts(a));
        return id ? after(h, `Added the app as area ${id}.`) : "Not added: that app is in the layout already (or the room has no layout and create was false).";
      },
    }),
    define({
      name: "change_area",
      title: "Change what an area shows",
      description: "Show something else in an area, where it is: the conversation, a topic (topicEventId), an app (appEventId). For a web page use navigate_website.",
      shape: {
        areaId: AreaId,
        show: z.enum(["conversation", "topic", "app"]),
        ref: z.string().max(255).optional().describe("The topic's topicEventId or the app's appEventId."),
      },
      run: async (h, a) => {
        if (a.show !== "conversation" && !a.ref) throw new Error(`Give the ${a.show}'s ${a.show === "app" ? "appEventId" : "topicEventId"} as ref.`);
        await h.showInArea(a.areaId, a.show === "app" ? { kind: "app", ref: a.ref } : { kind: "chat", ...(a.show === "topic" ? { ref: a.ref } : {}) });
        return after(h, `Area ${a.areaId} shows the ${a.show}.`);
      },
    }),
    define({
      name: "set_area_header",
      title: "Show or hide a header",
      description: "Show or hide an area's header (a topic's or app's name, a website's address bar) for everyone. The conversation has none.",
      shape: { areaId: AreaId, show: z.boolean() },
      run: async (h, a) => (await h.setAreaHeader(a.areaId, a.show), after(h, `Area ${a.areaId}'s header is ${a.show ? "shown" : "hidden"}.`)),
    }),
    define({
      name: "remove_from_layout",
      title: "Remove an area",
      description: "Take an area out of the layout (what it showed stays in the conversation); the others share its room.",
      shape: { areaId: AreaId },
      run: async (h, a) => (await h.removeFromLayout(a.areaId), after(h, `Removed area ${a.areaId}.`)),
    }),
    define({
      name: "clear_layout",
      title: "Clear the layout",
      description: "Back to just the conversation, for everyone (topics and apps stay in it).",
      shape: {},
      run: async (h) => (await h.clearLayout(), "The room is back to just the conversation."),
    }),
  ];
}
