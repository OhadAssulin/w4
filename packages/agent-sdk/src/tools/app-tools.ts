// Tools for changing an app in place, for an agent's model, defined once and served
// by any runtime (like layoutTools): the crew, the gateway's hosted agents and the
// W4 MCP server. Plus how referenced apps are shown to a model.
import { TEMPLATE_NAMES } from "@w4/app-kit";
import { z } from "zod";
import type { RoomHandle } from "../room/handle.js";
import type { AppView } from "../room/app-changes.js";
import type { LayoutTool } from "./layout-tools.js";

/** A model tool bound to one room (same shape as the layout tools). */
export type RoomTool = LayoutTool;

/** For a system prompt: how to change apps in place. */
export const APP_REVISION_GUIDE = `Changing an app: when someone asks to change an app you made (often by naming it with @, e.g. "@Hotel shortlist add a price filter"), change it in place with revise_app. Never post a new app for it: people keep it where they put it (in the chat, their side panel, the room's layout) and its shared state (likes, votes) stays. A template app changes through its data (give the whole new data object); an HTML app through its new html (the whole document or fragment, rewritten from the one you have). Then say in one line what changed. Apps another agent made are theirs: you can read them, but only their agent can change them; when someone asks to change one, leave that to its agent (it was asked too) and answer the rest.`;

function define<S extends z.ZodRawShape>(def: { name: string; title: string; description: string; shape: S; run: (h: RoomHandle, a: z.infer<z.ZodObject<S>>) => Promise<string> }): RoomTool {
  const parser = z.object(def.shape);
  return { ...def, run: async (h, args) => def.run(h, parser.parse(args)) };
}

const AppEventId = z.string().min(1).max(255).describe("The app's appEventId (from the referenced or open apps).");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}… (cut)` : s);

/** Who asked for the change: the sender of the message being answered, when the handle is a message context. */
const requester = (h: RoomHandle): string | undefined => (h as unknown as { sender?: { userId?: string } }).sender?.userId;

/** Pure: one app, the way a model reads it. */
export function describeApp(v: AppView, names: Record<string, string> = {}, opts: { sourceChars?: number; stateChars?: number } = {}): string {
  const who = names[v.agent] ?? v.agent;
  const head = `App "${v.title}" appEventId=${v.appEventId} · ${v.mine ? "yours: change it with revise_app" : `made by ${who}: only ${who} can change it`}${v.revision ? ` · changed ${v.revision}×, last: "${v.note ?? ""}"` : ""}`;
  const lines = [head];
  if (v.summary) lines.push(`summary: ${v.summary}`);
  if (v.source && "template" in v.source) lines.push(`template: ${v.source.template}`, `data: ${clip(JSON.stringify(v.source.data), opts.sourceChars ?? 20_000)}`);
  else if (v.source) lines.push(`html:\n${clip(v.source.html, opts.sourceChars ?? 60_000)}`);
  lines.push(`shared state (version ${v.version}): ${clip(JSON.stringify(v.state), opts.stateChars ?? 3_000)}`);
  return lines.join("\n");
}

/** Pure: the apps a message refers to with @, as a prompt section (empty string: none). */
export function describeRefApps(views: AppView[], names: Record<string, string> = {}): string {
  if (!views.length) return "";
  return `<referenced_apps>\nThe message refers to these apps with @.\n\n${views.map((v) => describeApp(v, names)).join("\n---\n")}\n</referenced_apps>`;
}

export function appTools(): RoomTool[] {
  return [
    define({
      name: "get_app",
      title: "Read an app",
      description: "Read one of the room's apps: your own in full (its template data, or the HTML you wrote, and its shared state), or another agent's state.",
      shape: { appEventId: AppEventId },
      run: async (h, a) => {
        const v = await h.viewApp(a.appEventId);
        return v ? describeApp(v) : `There's no app ${a.appEventId} here (or it can't be read).`;
      },
    }),
    define({
      name: "revise_app",
      title: "Change an app",
      description:
        "Change one of your apps in place (same app, same place, people's state kept): a template app through new data, an HTML app through new html, and/or its title, summary or icon. Everyone sees it change and can undo it.",
      shape: {
        appEventId: AppEventId,
        note: z.string().min(1).max(200).describe("One line on what changed, shown to everyone: 'Added a price filter'."),
        data: z.record(z.string(), z.unknown()).optional().describe("Template apps: the whole new data object (photo references like w4img:0 keep their photos)."),
        template: z.enum(TEMPLATE_NAMES).optional().describe("Only to switch to another template (with its data)."),
        html: z.string().max(60_000).optional().describe("HTML apps: the whole new HTML (it replaces the old)."),
        title: z.string().max(60).optional(),
        summary: z.string().max(160).optional(),
        icon: z.string().max(40).optional().describe("A Lucide icon name."),
        statePatch: z.record(z.string(), z.unknown()).optional().describe("Merge into the shared state (null deletes a key)."),
        stateReplace: z.record(z.string(), z.unknown()).optional().describe("Only when the new version needs a different state shape."),
      },
      run: async (h, a) => {
        const by = requester(h);
        const changed = await h.reviseApp(a.appEventId, {
          note: a.note,
          ...(by ? { by } : {}),
          ...(a.data !== undefined ? { data: a.data } : {}),
          ...(a.template ? { template: a.template } : {}),
          ...(a.html !== undefined ? { html: a.html } : {}),
          ...(a.title ? { title: a.title } : {}),
          ...(a.summary ? { summary: a.summary } : {}),
          ...(a.icon ? { icon: a.icon } : {}),
          ...(a.stateReplace ? { state: { replace: a.stateReplace } } : a.statePatch ? { state: { patch: a.statePatch } } : {}),
        });
        return `Changed "${changed.title}" in place (version ${changed.revision.n}${changed.stateChanged ? ", shared state updated" : ""}). People see "${a.note}" and can undo it.`;
      },
    }),
  ];
}
