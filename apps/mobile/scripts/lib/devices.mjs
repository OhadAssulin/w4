// One person's devices for the continuity tests: the Mac (the real desktop app,
// the same user data every run: one device), an iPhone (Simulator) and an Android
// phone (emulator), each run through a list of harness steps.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "../../../desktop/scripts/electron-env.mjs";

const DESKTOP = join(import.meta.dirname, "../../../desktop");
const MOBILE = join(import.meta.dirname, "../..");

/** Failures so far; `fail(why)` records one (each run stops at the first failed device). */
export function failures(tag) {
  const list = [];
  return {
    list,
    fail(why) {
      list.push(why);
      console.log(`[${tag}] FAIL: ${why}`);
    },
    get failed() {
      return list.length > 0;
    },
  };
}

/** Runs the desktop app through `steps`; resolves with its harness lines. */
export function mac(name, steps, { out, userData, onFail }) {
  const script = join(DESKTOP, ".harness", `continuity-${name}.json`);
  writeFileSync(script, JSON.stringify(steps));
  const lines = [];
  return new Promise((resolve) => {
    const child = spawn(join(DESKTOP, "node_modules/.bin/electron"), ["."], {
      cwd: DESKTOP,
      env: { ...electronEnv(), W4_SCREENSHOT: out, W4_USER_DATA: userData, W4_HARNESS_SCRIPT: script },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!line.includes("[harness]")) continue;
        console.log(`[mac] ${line.replace(/^.*\[harness\] /, "").slice(0, 240)}`);
        lines.push(line);
        const result = line.split(" → ")[1] ?? "";
        if (/^(not found|timeout|no input|still there|failed)/i.test(result)) onFail(`mac ${name}: ${line.slice(0, 200)}`);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", () => resolve(lines));
  });
}

const PHONES = {
  iphone: { script: "ios-harness.mjs", out: "W4_IOS_OUT", keep: "W4_IOS_KEEP", tag: "[ios]" },
  android: { script: "android-harness.mjs", out: "W4_ANDROID_OUT", keep: "W4_ANDROID_KEEP", tag: "[android]" },
};

/** Runs the iPhone or Android app through `steps`; `keep`: the same install (the same device). */
export function phone(kind, name, steps, { out, keep, onFail }) {
  const p = PHONES[kind];
  const file = join(out, `${kind}-${name}.json`);
  writeFileSync(file, JSON.stringify(steps));
  return new Promise((resolve) => {
    const child = spawn("node", [join(MOBILE, "scripts", p.script), file], {
      env: { ...process.env, [p.out]: out, ...(keep ? { [p.keep]: "1" } : {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!line.trim()) continue;
        console.log(line.replace(p.tag, `[${kind}]`).slice(0, 260));
        if (line.startsWith("FAILED")) onFail(`${kind} ${name}`);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      if (code !== 0) onFail(`${kind} ${name} exited ${code}`);
      resolve();
    });
  });
}

/** Signing in on a new device with the account's recovery key. */
export const signInWithKey = (email, key) => [
  "ready",
  "click:Continue with email",
  `type:Email address=${email}`,
  "click:Continue",
  "phase:verify-device",
  "click:Use your recovery key",
  `type:Recovery key=${key}`,
  "click:Unlock my messages",
  "phase:ready",
];

/** The recovery key the desktop's sign-up printed (read-recovery-key step). */
export const recoveryKeyFrom = (lines) => lines.map((l) => l.match(/read-recovery-key → KEY:([A-Za-z0-9 ]+)/)?.[1]).find(Boolean)?.trim();
