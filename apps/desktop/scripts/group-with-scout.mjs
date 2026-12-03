#!/usr/bin/env node
// A group with two people and an agent, using a shared MCP App (see lib/duo.mjs).
//  1. Ava adds Ben as a friend, then creates "Lunch Friday" with Ben and Scout.
//  2. Ben joins and answers. Ava @mentions Scout and asks for a shortlist.
//  3. Scout replies with an interactive app. Both open it.
//  4. Ava clicks Like inside the app; Ben's copy must show her like, and he
//     likes the same option; Ava's copy must then show both likes.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/group-with-scout.mjs http://192.168.1.20:8080 [--watch]
//
// Needs the stack, API, gateway (with an LLM key) running, and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("group-with-scout.mjs");
const { ava, ben, pace } = args;
const GROUP = `Lunch Friday ${args.stamp}`;
const COMPOSER = "type:Message everyone…";
const hi = "Hey Ben, lunch on Friday? 🍽️";
const answer = "Count me in! Somewhere with good vegetarian options please 🌱";
const ask =
  "@Scout can you find us 4 vegetarian-friendly lunch spots in Tel Aviv for Friday around 12:30? Send them as a shortlist we can both like.";
const wrapUp = "We both like it — let's book it!";

// Runs inside the app frame (w4app://). Likes are shared state keyed by user id.
const sleepJs = "const pause = (ms) => new Promise((r) => setTimeout(r, ms));";
const likeFirst = `app-js:await w4.ready; ${sleepJs}
  let card = null; for (let i = 0; i < 50 && !(card = document.querySelector('article.option')); i++) await pause(200);
  if (!card) return 'FAIL no options in the app';
  card.querySelector('.option-actions .btn-sm').click();
  return 'Ava likes ' + card.querySelector('.option-name').textContent;`;
const likeWhatAvaLikes = `app-js:await w4.ready; ${sleepJs}
  const me = w4.me && w4.me.userId;
  const other = () => { const L = w4.state.likes || {}; for (const u of Object.keys(L)) { if (u === me || u === '$me') continue;
    const id = Object.keys(L[u] || {}).find((k) => L[u][k]); if (id) return id; } return null; };
  let id = null; for (let i = 0; i < 300 && !(id = other()); i++) await pause(200);
  if (!id) return 'FAIL never saw a like from Ava';
  const opt = w4.state.options.find((o) => o.id === id);
  await pause(1500);
  const card = [...document.querySelectorAll('article.option')].find((a) => a.querySelector('.option-name').textContent === opt.name);
  if (!card) return 'FAIL no card for ' + opt.name;
  card.querySelector('.option-actions .btn-sm').click();
  return 'Ben saw Ava like ' + opt.name + ' and liked it too';`;
const seeTwoLikes = `app-js:await w4.ready; ${sleepJs}
  const count = () => { const L = w4.state.likes || {}; const n = {};
    for (const u of Object.keys(L)) for (const k of Object.keys(L[u] || {})) if (L[u][k]) n[k] = (n[k] || 0) + 1; return n; };
  let best = null; for (let i = 0; i < 300; i++) { best = Object.entries(count()).find(([, n]) => n >= 2); if (best) break; await pause(200); }
  if (!best) return 'FAIL never saw two likes: ' + JSON.stringify(count());
  return 'Both like ' + w4.state.options.find((o) => o.id === best[0]).name + ' (version ' + w4.version + ')';`;

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  `room:${GROUP}`,
  "join-invites",
  `room:${GROUP}`,
  `wait:${hi}`,
  ...pace,
  `${COMPOSER}=${answer}`,
  "key:Enter",
  "sent",
  "wait:Open app",
  "sleep:1500",
  "click:Open app",
  "sleep:2500",
  "shot:ben-1-app",
  likeWhatAvaLikes,
  "sleep:2000",
  "shot:ben-2-liked",
  `wait:${wrapUp}`,
  "sleep:1000",
  "shot:ben-3-final",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  "modal:new-conversation", // ⌘N; the W4 theme has no button for it
  "type:Search friends and agents=Ben",
  `dialog-click:${ben.name}`,
  "type:Search friends and agents=Scout",
  "dialog-click:Scout",
  `type:My next guitar=${GROUP}`,
  "sleep:600",
  "shot:ava-1-new-group",
  "dialog-click:Create conversation",
  "sleep:1500",
  `${COMPOSER}=${hi}`,
  "key:Enter",
  "sent",
  `wait:${answer}`,
  ...pace,
  `${COMPOSER}=@Scou`,
  "key:Enter",
  `${COMPOSER}=${ask}`,
  "click:Send",
  "sent",
  "wait:Open app",
  "sleep:1500",
  "click:Open app",
  "sleep:2500",
  "shot:ava-2-app",
  ...pace,
  likeFirst,
  seeTwoLikes,
  "sleep:1500",
  "shot:ava-3-both-like",
  ...pace,
  `${COMPOSER}=${wrapUp}`,
  "key:Enter",
  "sent",
  "sleep:2000",
  "shot:ava-4-final",
  "state",
];

// One line each, so the harness log shows every step's result.
const oneLine = (steps) => steps.map((st) => st.replace(/\s*\n\s*/g, " "));

await runDuo({
  out: join(import.meta.dirname, "../.harness/group-with-scout"),
  args,
  benSteps: oneLine(benSteps),
  avaSteps: oneLine(avaSteps),
  success: "GROUP WORKED: people + agent + shared app.",
});
