// A group poll agent: "@Poll lunch: tacos, ramen, salad" posts a poll app
// (the app-kit `poll` template, no LLM). People vote inside the app; the
// SDK keeps the shared state, and this agent tallies the votes in chat.
import { createAgent, type AppStateSnapshot } from "@w4/agent-sdk";

const agent = await createAgent({
  agentToken: process.env.W4_AGENT_TOKEN,
  name: "Poll",
  starterPrompts: ["Poll: where should we eat? Tacos, ramen, salad"],
});

/** "Lunch: tacos, ramen, salad" → { question, options } */
function parsePoll(text: string): { question: string; options: string[] } | null {
  const body = text.replace(/^@?poll\b[:,]?\s*/i, "").trim();
  const [head, tail] = body.includes(":") ? [body.slice(0, body.indexOf(":")), body.slice(body.indexOf(":") + 1)] : ["Quick vote", body];
  const options = tail.split(/,|\bor\b|\n/).map((s) => s.trim().replace(/[?.!]+$/, "")).filter(Boolean);
  const question = head.trim() ? head.trim()[0]!.toUpperCase() + head.trim().slice(1) : "Quick vote";
  return options.length >= 2 ? { question, options: options.slice(0, 6) } : null;
}

const slug = (s: string, i: number) => `${s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "option"}-${i}`;

function tally(app: AppStateSnapshot): { name: string; votes: number }[] {
  const options = (app.state.options ?? []) as { id: string; name: string }[];
  const votes = (app.state.votes ?? {}) as Record<string, string>;
  return options
    .map((o) => ({ name: o.name, votes: Object.values(votes).filter((v) => v === o.id).length }))
    .sort((a, b) => b.votes - a.votes);
}

agent.onMessage(async (ctx) => {
  const poll = parsePoll(ctx.text);
  if (!poll) {
    await ctx.reply("Tell me what to vote on, e.g. **Lunch: tacos, ramen, salad**.", { suggestions: ["Lunch: tacos, ramen, salad"] });
    return;
  }
  await ctx.reply(`Here's a quick vote on **${poll.question}**. Tap an option to vote; you can change your mind.`);
  await ctx.sendApp({
    template: "poll",
    data: {
      title: poll.question,
      eyebrow: "Quick vote",
      heading: poll.question,
      subtitle: `Started by ${ctx.sender.displayName}. Everyone gets one vote.`,
      listTitle: "Options",
      options: poll.options.map((name, i) => ({ id: slug(name, i), name, blurb: "" })),
      footer: "Run by the Poll agent",
    },
  });
});

// Called after anyone votes (the SDK already merged and broadcast the state).
const lastLeader = new Map<string, string>();
agent.onAppStateChange(async (ctx) => {
  if (!("votes" in ctx.patch)) return;
  const [leader, second] = tally(ctx.app);
  if (!leader || leader.votes === 0 || leader.votes === second?.votes) return;
  if (lastLeader.get(ctx.app.appEventId) === leader.name) return;
  lastLeader.set(ctx.app.appEventId, leader.name);
  await ctx.reply(`**${leader.name}** is in the lead with ${leader.votes} vote${leader.votes === 1 ? "" : "s"}.`);
});

agent.start();
