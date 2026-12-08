// Runs two real W4 apps at once, each a different person, driven by the
// screenshot harness (see src/renderer/src/harness/steps.ts).
//   Ben  connects through the public server address (like a friend's computer).
//   Ava  connects to this computer (localhost).
// --watch shows both windows side by side, paces the scenario for a human and
// leaves both apps open afterwards.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../..");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");

/** Reads `<public url> [--watch]` from the command line, or exits with usage. */
export function duoArgs(script) {
  const url = (process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "").replace(/\/+$/, "");
  if (!/^https?:\/\//.test(url)) {
    console.error(`usage: node apps/desktop/scripts/${script} <public server url> [--watch]`);
    process.exit(2);
  }
  const watch = process.argv.includes("--watch");
  const s = Date.now().toString(36).slice(-5);
  return {
    url,
    watch,
    stamp: s,
    pace: watch ? ["sleep:2500"] : [],
    ava: { key: "ava", name: "Ava Stone", handle: `ava_${s}`, email: `ava.${s}@example.com`, server: null },
    ben: { key: "ben", name: "Ben Okafor", handle: `ben_${s}`, email: `ben.${s}@example.com`, server: url },
  };
}

/** Email-only sign-up and onboarding. */
export const signUp = (p) => [
  "ready",
  "click:Continue with email",
  `type:Email address=${p.email}`,
  "click:Continue",
  "phase:onboarding",
  `type:Maya Roth=${p.name}`,
  `type:maya=${p.handle}`,
  "sleep:1200",
  "click:Continue",
  "wait:I saved my recovery key",
  "click:I saved my recovery key",
  "click:Continue",
  "wait:Meet your first agent",
  "click:Noa",
  "click:Say hi to",
  "click:Done", // waits for the button; the step's heading is hidden on narrow windows
  "phase:ready",
  "sleep:1500",
];

/** Ava sends Ben a friend request by handle; Ben accepts it when it arrives. */
export const sendRequest = (to) => ["go:people", `type:Search people=${to.handle}`, "click:Add", "sleep:800"];
export const acceptRequest = () => ["go:people", "wait:Requests (1)", "click:Accept", "sleep:1500"];

/**
 * Launches Ben, then Ava once Ben is signed in; resolves when both scripts finish. `after()` may check more
 * once both are done (e.g. what a fake server received) and returns more failures.
 */
export async function runDuo({ out, args, benSteps, avaSteps, success, after }) {
  const onDone = new Map();
  const launch = (person, steps, onLine) => {
    const dir = join(out, person.key);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, "userdata"), { recursive: true });
    if (person.server) writeFileSync(join(dir, "userdata/server.json"), JSON.stringify({ url: person.server }));
    writeFileSync(join(dir, "steps.json"), JSON.stringify(steps));
    // W4_FAKE_MEDIA: Chromium's fake camera (test pattern) and microphone (beep), no prompts.
    const env = { ...process.env, W4_FAKE_MEDIA: process.env.W4_FAKE_MEDIA ?? "1", W4_SCREENSHOT: out, W4_USER_DATA: join(dir, "userdata"), W4_HARNESS_SCRIPT: join(dir, "steps.json") };
    if (args.watch) Object.assign(env, { W4_HARNESS_SIDE: person.key === "ben" ? "right" : "left", W4_HARNESS_KEEP_OPEN: "1" });
    delete env.W4_API_URL;
    delete env.W4_HOMESERVER_URL;
    const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const failures = [];
    const read = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
        console.log(`${person.key} ${line}`);
        if (/→ (not found|no input|timeout|no room|phase is|messages still|no app frame|no website area|failed|error:|FAIL)/.test(line)) failures.push(line);
        onLine?.(line);
        if (line.includes("[harness] state →")) onDone.get(person.key)?.();
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    // In watch mode the windows stay open: done once the last step ("state") has run.
    return new Promise((resolve) => {
      child.on("exit", () => resolve(failures));
      if (args.watch) onDone.set(person.key, () => resolve(failures));
    });
  };

  console.log(`Ben (${args.url}) and Ava (localhost) — handles @${args.ben.handle}, @${args.ava.handle}`);
  let startAva;
  const benReady = new Promise((r) => (startAva = r));
  const benDone = launch(args.ben, benSteps, (line) => line.includes("phase:ready → ok") && startAva());
  await benReady;
  const avaDone = launch(args.ava, avaSteps);
  const failures = [...(await benDone), ...(await avaDone)];
  if (after) failures.push(...(await after()));
  console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `${success} Screenshots in ${out}`);
  if (args.watch) console.log("Both windows stay open — keep going in either one. Quit them with ⌘Q.");
  else process.exit(failures.length ? 1 : 0);
}
