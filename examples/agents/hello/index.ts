// The smallest Web4 agent: greets whoever talks to it.
import { createAgent } from "@w4/agent-sdk";

const agent = await createAgent({ agentToken: process.env.W4_AGENT_TOKEN, name: "Hello", starterPrompts: ["Say hi"] });
agent.onMessage(async (ctx) => {
  await ctx.reply(`Hi ${ctx.sender.displayName}!`, { suggestions: ["Show me a poll"] });
});
agent.start();
