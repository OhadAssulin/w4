// probe-test's last part: notifications from the server after you quit W4.
// Ben's app (signed in by the harness run before) starts the way it does after
// ⌘Q, in the background: no window, the menu bar icon, the push stream. Noha
// asks Probe to ping Ben; the server's pushes must come out as notifications
// that name who wrote and say "New message" (the text stays encrypted).
import { spawn } from "node:child_process";
import { join } from "node:path";
import { electronEnv } from "../electron-env.mjs";
import { sleep } from "./peers.mjs";

const ROOT = join(import.meta.dirname, "../..");

export async function pushCheck({ userData, toProbe, knicksRoom, log }) {
  if (!knicksRoom) return ["push: Noha isn't in the group to ask Probe from"];
  const lines = [];
  const notes = [];
  // W4_SCREENSHOT: no real menu bar icon or notifications on screen (they're logged); DRY: opening W4 is only logged.
  const env = { ...electronEnv(), W4_USER_DATA: userData, W4_SCREENSHOT: join(userData, ".."), W4_BACKGROUND: "1", W4_NOTIFY_LOG: "1", W4_BACKGROUND_DRY: "1" };
  const child = spawn(join(ROOT, "node_modules/.bin/electron"), [".", "--w4-background"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const exited = new Promise((r) => child.on("exit", r));
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (!/\[(push|notify|background)\]/.test(line)) continue;
      console.log(`ben(background) ${line.slice(0, 300)}`);
      lines.push(line);
      if (line.startsWith("[notify] ")) notes.push(JSON.parse(line.slice("[notify] ".length)));
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  const until = async (ok, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (ok()) return true;
    return false;
  };
  const problems = [];
  try {
    if (!(await until(() => lines.some((l) => /\[push\].*(stream open|connected)/i.test(l)), 40_000))) {
      problems.push("push: the background app never opened its push stream");
      return problems;
    }
    log("background app is listening; Noha asks Probe for a ping");
    await toProbe(knicksRoom, "ping me in 3");
    const fromBoth = () => notes.some((n) => /Noha/.test(n.title)) && notes.filter((n) => /Probe/.test(n.title)).length >= 2;
    if (!(await until(fromBoth, 45_000))) problems.push(`push: expected notifications from Noha and two from Probe, got ${JSON.stringify(notes)}`);
    if (notes.some((n) => /ping me in|seconds are up/i.test(n.body ?? ""))) problems.push(`push: an encrypted message's text reached the notification: ${JSON.stringify(notes)}`);
    if (notes.length && !notes.every((n) => n.roomId === knicksRoom)) problems.push(`push: a notification for another conversation: ${JSON.stringify(notes)}`);
    log(`notifications from the server: ${JSON.stringify(notes)}`);
  } finally {
    child.kill();
    await Promise.race([exited, sleep(5000)]);
  }
  return problems;
}
