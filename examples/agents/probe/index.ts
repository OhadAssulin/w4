// Probe: a test agent for W4's group, background, link and push features. No
// model: it does exactly what you type (in a direct chat, or @Probe in a group).
//   group with @maya:w4.local [called Trip]  start a group with your contacts (reachOut)
//   add @maya:w4.local                        add contacts to this group (addToGroup)
//   background dawn | none | picture <url>    this conversation's background, for everyone
//   groups                                    an app whose buttons open the groups (w4.openConversation)
//   ping me in 20                             a message in 20 s (quit W4 to test notifications)
import { createAgent, BACKGROUND_PRESET_IDS, conversationLink, type BackgroundInput, type MessageContext } from "@w4/agent-sdk";
import { GROUPS_APP_HTML, type ProbeGroup } from "./app.js";

const agent = await createAgent({
  agentToken: process.env.W4_AGENT_TOKEN,
  name: process.env.W4_AGENT_NAME ?? "Probe",
  starterPrompts: ["help", "groups"],
});

const HELP = [
  "I test W4's newer features. Try:",
  "- **group with** @someone:server [**called** a name]: a group with your contacts",
  "- **add** @someone:server: add a contact to this group",
  `- **background** ${BACKGROUND_PRESET_IDS.slice(0, 4).join(" | ")} | none | picture <https url>: for everyone here`,
  "- **groups**: an app with a button for each group I started for you",
  "- **ping me in** 20: a message in 20 seconds (quit W4 first to test notifications)",
].join("\n");

/** Groups started for each person (in memory: a test agent). */
const groupsFor = new Map<string, ProbeGroup[]>();
const userIds = (text: string) => [...new Set(text.match(/@[\w.=\-/+]+:[\w.-]+(:\d+)?/g) ?? [])];

async function startGroup(ctx: MessageContext, rest: string): Promise<void> {
  const to = userIds(rest);
  if (!to.length) return void (await ctx.reply("Who with? For example: group with @maya:w4.local"));
  const title = rest.match(/\bcalled\s+(.+)$/i)?.[1]?.trim() || `Probe group ${(groupsFor.get(ctx.sender.userId)?.length ?? 0) + 1}`;
  const res = await agent.reachOut({ onBehalfOf: ctx.sender.userId, to, title, purpose: "Testing W4 groups", text: `Hi! ${ctx.sender.displayName} asked me to start this group.` });
  const denied = res.denied.map((d) => `- ${d.target}: ${d.reason}`).join("\n");
  if (!res.roomId) return void (await ctx.reply(`I couldn't start it.\n${denied}`));
  await agent.setRoomBackground(res.roomId, "dawn");
  const names = to.filter((t) => !res.denied.some((d) => d.target === t)).join(", ");
  const list = groupsFor.get(ctx.sender.userId) ?? [];
  list.push({ roomId: res.roomId, title, with: names });
  groupsFor.set(ctx.sender.userId, list);
  await ctx.reply(`Started [${title}](${conversationLink(res.roomId)}) with ${names}.${denied ? `\nNot added:\n${denied}` : ""}`);
}

async function addPeople(ctx: MessageContext, rest: string): Promise<void> {
  const people = userIds(rest);
  if (!people.length) return void (await ctx.reply("Whom should I add? For example: add @maya:w4.local"));
  const res = await agent.addToGroup({ onBehalfOf: ctx.sender.userId, roomId: ctx.roomId, people });
  const denied = res.denied.map((d) => `- ${d.target}: ${d.reason}`).join("\n");
  await ctx.reply([res.added.length ? `Added ${res.added.join(", ")}.` : "I didn't add anyone.", denied].filter(Boolean).join("\n"));
}

function backgroundOf(rest: string): BackgroundInput | undefined {
  const value = rest.trim();
  if (value === "none") return null;
  const picture = value.match(/^picture\s+(\S+)/i)?.[1];
  if (picture) return { picture };
  return (BACKGROUND_PRESET_IDS as readonly string[]).includes(value) ? value : undefined;
}

async function setBackground(ctx: MessageContext, rest: string): Promise<void> {
  const background = backgroundOf(rest);
  if (background === undefined) return void (await ctx.reply(`Which one? ${BACKGROUND_PRESET_IDS.join(", ")}, none, or picture <https url>.`));
  try {
    const set = await ctx.setBackground(background);
    await ctx.reply(set ? "Done: everyone here sees the new background." : "Done: no background here, for everyone.");
  } catch (err) {
    await ctx.reply(`I couldn't: ${(err as Error).message}`);
  }
}

async function showGroups(ctx: MessageContext): Promise<void> {
  const groups = groupsFor.get(ctx.sender.userId) ?? [];
  await ctx.sendApp({ html: GROUPS_APP_HTML, title: "Probe groups", summary: `${groups.length} group${groups.length === 1 ? "" : "s"}`, icon: "users", state: { groups } });
}

async function pingLater(ctx: MessageContext, seconds: number): Promise<void> {
  const wait = Math.min(Math.max(seconds, 1), 600);
  await ctx.reply(`OK, I'll message you here in ${wait} seconds.`);
  const room = agent.room(ctx.roomId);
  setTimeout(() => void room.reply(`Ping! ${wait} seconds are up, ${ctx.sender.displayName}.`).catch(() => undefined), wait * 1000).unref?.();
}

agent.onMessage(async (ctx) => {
  const text = ctx.text.replace(/^@?probe\b[:,]?\s*/i, "").trim();
  const [, verb = "", rest = ""] = text.match(/^(group with|add|background|groups|ping me in|help)\b\s*(.*)$/is) ?? [];
  switch (verb.toLowerCase()) {
    case "group with":
      return startGroup(ctx, rest);
    case "add":
      return addPeople(ctx, rest);
    case "background":
      return setBackground(ctx, rest);
    case "groups":
      return showGroups(ctx);
    case "ping me in":
      return pingLater(ctx, Number.parseInt(rest, 10) || 20);
    default:
      return void (await ctx.reply(HELP, { suggestions: ["groups", "ping me in 20"] }));
  }
});

agent.start();
