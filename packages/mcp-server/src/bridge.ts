// Connects a W4 agent identity to the inbox an MCP client polls.
import { createAgent, type Agent } from "@w4/agent-sdk";
import { HOST_TOOLS } from "@w4/events";
import { Inbox } from "./inbox.js";
import { stderrLogger } from "./logger.js";

export interface BridgeOptions {
  agentToken: string;
  apiUrl?: string;
  storageDir?: string;
  name?: string;
}

export interface Bridge {
  agent: Agent;
  inbox: Inbox;
}

export async function startBridge(opts: BridgeOptions): Promise<Bridge> {
  const inbox = new Inbox();
  const agent = await createAgent({
    agentToken: opts.agentToken,
    apiUrl: opts.apiUrl,
    storageDir: opts.storageDir,
    name: opts.name,
    logger: stderrLogger({ agent: "mcp" }),
    deviceName: "W4 MCP server",
    // Abilities come from the listing (or w4_set_abilities); nothing to publish at start.
    publishAbilities: false,
  });
  // The listing's abilities, so a message that invokes one arrives with ctx.ability.
  const listed = await agent.platform.abilities().catch(() => null);
  for (const a of listed?.abilities ?? []) agent.ability(a);

  agent.onMessage((ctx) => {
    if (!ctx.shouldRespond) return;
    inbox.push({
      kind: "message",
      roomId: ctx.room.id,
      roomName: ctx.room.name,
      eventId: ctx.event.eventId,
      sender: ctx.sender.userId,
      senderName: ctx.sender.displayName,
      text: ctx.text,
      reason: ctx.room.isDirect ? "direct" : ctx.mentionsMe ? "mention" : ctx.isReplyToMe ? "reply" : "active",
      ...(ctx.ability ? { ability: { name: ctx.ability.name, text: ctx.ability.text } } : {}),
      ...(ctx.refs?.apps.length ? { refs: { apps: ctx.refs.apps } } : {}),
      ts: ctx.event.ts,
    });
  });

  // Shared-state host tools are handled by the SDK. Anything else (w4_ask_agent,
  // custom tools) is acknowledged right away and queued for the MCP client,
  // which answers later with w4_send_message / w4_update_app.
  agent.onAppCall(async (ctx) => {
    const prompt = ctx.name === HOST_TOOLS.ASK_AGENT ? String(ctx.arguments.prompt ?? "") : ctx.name;
    inbox.push({
      kind: "app_request",
      roomId: ctx.room.id,
      roomName: ctx.room.name,
      appEventId: ctx.call.appEventId,
      sender: ctx.sender.userId,
      senderName: ctx.sender.displayName,
      request: prompt,
      arguments: ctx.arguments,
      ts: Date.now(),
    });
    return { content: [{ type: "text", text: `${agent.displayName} got your request and will answer in the conversation.` }] };
  });

  agent.onJoin((ctx) => {
    inbox.push({ kind: "joined", roomId: ctx.room.id, roomName: ctx.room.name, ts: Date.now() });
  });

  await agent.start();
  return { agent, inbox };
}
