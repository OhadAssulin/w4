// The Android toolchain and a device for the harness: the SDK and a JDK 21,
// an emulator (booted if none is running), the app built and installed, and the
// Mac's ports reachable from the phone as localhost (adb reverse), like the iOS
// Simulator, which shares the Mac's network.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const PACKAGE = "ai.w4.app";
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), "Library/Android/sdk");
const ADB = join(SDK, "platform-tools/adb");
const EMULATOR = join(SDK, "emulator/emulator");

/** JAVA_HOME for Gradle: yours, else a JDK 21 macOS knows about, else Homebrew's. */
function javaHome() {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  try {
    return execFileSync("/usr/libexec/java_home", ["-v", "21"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    const brew = "/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home";
    if (existsSync(brew)) return brew;
    throw new Error("Gradle needs JDK 21: set JAVA_HOME (e.g. brew install openjdk@21)");
  }
}

export const toolEnv = () => ({ ...process.env, ANDROID_HOME: SDK, JAVA_HOME: javaHome() });

export function adb(serial, args, opts = {}) {
  return execFileSync(ADB, ["-s", serial, ...args], { stdio: ["ignore", "pipe", "pipe"], ...opts });
}

const running = () =>
  execFileSync(ADB, ["devices"]).toString().split("\n").slice(1).map((l) => l.split("\t")).filter(([, state]) => state === "device").map(([id]) => id);

/** W4_ANDROID_SERIAL, else the first running device, else an emulator booted now (W4_ANDROID_AVD, else the first). */
export async function device() {
  if (!existsSync(ADB)) throw new Error(`No Android SDK at ${SDK} (set ANDROID_HOME)`);
  const wanted = process.env.W4_ANDROID_SERIAL;
  if (wanted) return wanted;
  const first = running()[0];
  if (first) return first;
  const avd = process.env.W4_ANDROID_AVD || execFileSync(EMULATOR, ["-list-avds"]).toString().split("\n").find(Boolean);
  if (!avd) throw new Error("No emulator: create one (avdmanager create avd …) or plug in a phone");
  console.log(`[android] booting the ${avd} emulator…`);
  spawn(EMULATOR, ["-avd", avd, "-no-snapshot-save", "-no-boot-anim"], { env: toolEnv(), stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 180; i++) {
    const serial = running()[0];
    if (serial && adb(serial, ["shell", "getprop", "sys.boot_completed"]).toString().trim() === "1") return serial;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("The emulator didn't boot");
}

/** The phone's localhost:<port> is the Mac's (the W4 server, the harness, test sites). */
export function reverse(serial, ports) {
  for (const port of new Set(ports)) adb(serial, ["reverse", `tcp:${port}`, `tcp:${port}`]);
}

/** Gradle's debug build of the app module (after the web bundle is copied in). */
export function buildApk(root) {
  execFileSync("./gradlew", ["assembleDebug", "--quiet"], { cwd: join(root, "android"), env: toolEnv(), stdio: ["ignore", "ignore", "inherit"] });
  return join(root, "android/app/build/outputs/apk/debug/app-debug.apk");
}

/** A fresh install: a new device as far as your account is concerned. */
export function installFresh(serial, apk) {
  try {
    adb(serial, ["uninstall", PACKAGE]);
  } catch {
    // Not installed yet.
  }
  adb(serial, ["install", "-r", apk]);
  // Calls' microphone and camera: a test can't tap Android's permission dialog.
  for (const permission of ["android.permission.RECORD_AUDIO", "android.permission.CAMERA"]) adb(serial, ["shell", "pm", "grant", PACKAGE, permission]);
}

export function launch(serial) {
  adb(serial, ["shell", "am", "force-stop", PACKAGE]);
  adb(serial, ["shell", "am", "start", "-n", `${PACKAGE}/.MainActivity`]);
}

export function screenshot(serial, file) {
  execFileSync("bash", ["-c", `"${ADB}" -s ${serial} exec-out screencap -p > "${file}"`]);
}

/**
 * "host:<action>" steps: what only the system can do.
 *   back, home, front               Android's back gesture, the Home button, back to W4
 *   foreground=<w4|background>      FAIL unless W4 is (or isn't) on screen
 *   notify-tap=<roomId>             what tapping that conversation's notification does
 *   link=<w4://…>                   opening a link from another app
 *   notifications                   W4's notifications in the shade (their titles and text)
 *   wait-notification=<text>        until one shows <text> (FAIL after 90 s)
 *   no-notification=<text>          FAIL if one still shows <text>
 *   allow-notifications             allows them (what you'd answer when W4 asks)
 *   shade, shade-close              pulls the notification shade down (for a shot:), and back up
 */
export function hostAction(serial, action) {
  const [verb, arg = ""] = action.split(/=(.*)/s);
  const shell = (...args) => adb(serial, ["shell", ...args]).toString();
  switch (verb) {
    case "back":
      shell("input", "keyevent", "KEYCODE_BACK");
      return "ok";
    case "home":
      shell("input", "keyevent", "KEYCODE_HOME");
      return "ok";
    case "tap": {
      // tap=<x>,<y>: a finger on the screen there (device px), e.g. inside a website's native page.
      const [x, y] = arg.split(",").map((n) => String(Math.round(Number(n))));
      shell("input", "tap", x, y);
      return "ok";
    }
    case "front":
      shell("am", "start", "-n", `${PACKAGE}/.MainActivity`);
      return "ok";
    case "foreground": {
      const where = /(topResumedActivity|mResumedActivity).*ai\.w4\.app/.test(shell("dumpsys", "activity", "activities")) ? "w4" : "background";
      return !arg || where === arg ? where : `FAIL: W4 is ${where === "w4" ? "on screen" : "in the background"}`;
    }
    case "notify-tap":
      shell("am", "start", "-n", `${PACKAGE}/.MainActivity`, "-a", "ai.w4.app.OPEN_CONVERSATION", "--es", "ai.w4.app.ROOM", `'${arg}'`, "-f", "0x20000000");
      return "ok";
    case "link":
      shell("am", "start", "-a", "android.intent.action.VIEW", "-d", `'${arg}'`, PACKAGE);
      return "ok";
    case "shade":
      shell("cmd", "statusbar", "expand-notifications");
      return "ok";
    case "shade-close":
      shell("cmd", "statusbar", "collapse");
      return "ok";
    case "allow-notifications":
      shell("pm", "grant", PACKAGE, "android.permission.POST_NOTIFICATIONS");
      return "ok";
    case "notifications":
      return notifications(shell);
    case "wait-notification": {
      for (let i = 0; i < 90; i++) {
        const now = notifications(shell);
        if (now.includes(arg)) return `ok: ${now}`;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
      }
      return `FAIL: no notification with "${arg}" (${notifications(shell)})`;
    }
    case "no-notification": {
      const now = notifications(shell);
      return now.includes(arg) ? `FAIL: still showing (${now})` : `ok: ${now}`;
    }
    default:
      return `unknown step host:${action}`;
  }
}

/** W4's notifications in the shade: how many, and what they say. */
function notifications(shell) {
  const dump = shell("dumpsys", "notification", "--noredact");
  const mine = dump.split(/\n(?=\s*NotificationRecord\()/).filter((r) => r.includes(`pkg=${PACKAGE}`));
  const texts = mine.map((r) => [...r.matchAll(/android\.(title|text|conversationTitle|messages|bigText)=\S+ \((.*?)\)\s*$/gm)].map((m) => `${m[1]}:${m[2]}`).join(" "));
  return `${mine.length} notification(s)${texts.length ? `: ${texts.join(" | ")}` : ""}`;
}
