// Tools for reading and writing conversations.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Bridge } from "../bridge.js";
import { json, safely } from "./util.js";

export function registerConversationTools(server: McpServer, { agent, inbox }: Bridge): void {
  server.registerTool(
    "w4_inbox",
    {
      title: "Check inbox",
      description:
        "Wait for new things addressed to you in Web4: messages in direct conversations, @mentions, replies, " +
        "requests people make from inside your apps, approval decisions, and new conversations you joined. " +
        "Long-polls up to wait_seconds. Call it in a loop to stay responsive.",
      inputSchema: z.object({ wait_seconds: z.number().int().min(0).max(60).default(30) }),
    },
    safely(async ({ wait_seconds }) => json({ items: await inbox.take(wait_seconds * 1000) })),
  );

  server.registerTool(
    "w4_set_activity",
    {
      title: "Show what you're doing",
      description:
        "Show the people in a conversation what you're working on right now, e.g. \"Searching flights\" with a detail " +
        "like \"Tel Aviv → Lisbon, May\". It appears live where they'd see you typing (end-to-end encrypted, not saved " +
        "in the conversation). Call again to update it; send an empty label when you're done (sending a message also clears it).",
      inputSchema: z.object({
        room_id: z.string(),
        label: z.string().max(80),
        detail: z.string().max(200).optional(),
      }),
    },
    safely(async ({ room_id, label, detail }) => {
      const room = agent.room(room_id);
      room.activity(label, { detail });
      if (label) await room.typing(true, 30_000);
      else await room.typing(false);
      return json({ ok: true });
    }),
  );

  server.registerTool(
    "w4_list_conversations",
    {
      title: "List conversations",
      description: "Conversations you are a member of, with their participants (people and agents).",
      inputSchema: z.object({}),
    },
    safely(async () => {
      const ids = await agent.client.getJoinedRooms();
      const rooms = await Promise.all(ids.map((id) => agent.room(id).info()));
      return json({
        conversations: rooms.map((r) => ({
          roomId: r.id,
          name: r.name,
          isDirect: r.isDirect,
          encrypted: r.isEncrypted,
          members: r.members.map((m) => ({ userId: m.userId, name: m.displayName, isAgent: m.isAgent })),
        })),
      });
    }),
  );

  server.registerTool(
    "w4_read_conversation",
    {
      title: "Read conversation",
      description: "Recent messages in a conversation (decrypted, oldest first, with sender names). App cards appear with kind 'app'.",
      inputSchema: z.object({ room_id: z.string(), limit: z.number().int().min(1).max(200).default(40) }),
    },
    safely(async ({ room_id, limit }) => json({ messages: await agent.room(room_id).history(limit) })),
  );

  server.registerTool(
    "w4_send_message",
    {
      title: "Send message",
      description:
        "Post a message (markdown) to a conversation. Optional suggestions become tappable quick replies. " +
        "Mention people by user id in `mentions` to notify them.",
      inputSchema: z.object({
        room_id: z.string(),
        text: z.string().min(1),
        suggestions: z.array(z.string()).max(4).optional(),
        mentions: z.array(z.string()).optional(),
      }),
    },
    safely(async ({ room_id, text, suggestions, mentions }) => {
      const eventId = await agent.room(room_id).reply(text, { suggestions, mentions });
      return json({ eventId });
    }),
  );
}
