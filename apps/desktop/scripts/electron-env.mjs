// Electron refuses a few Node options (the OpenSSL / FIPS ones: it's built on
// BoringSSL) and logs an error for each at startup, e.g.
//   The NODE_OPTION --use-bundled-ca is not supported in Electron
// when a shell profile exports NODE_OPTIONS=--use-bundled-ca. This drops them
// for W4's Electron processes only; the shell keeps its NODE_OPTIONS for
// everything else.
//   node scripts/electron-env.mjs <command> [args…]   (runs it with a clean NODE_OPTIONS)
//   import { electronEnv } from "./electron-env.mjs"  (for scripts that spawn Electron)
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Options Electron's Node rejects; the ones marked true take a value (`--flag value` or `--flag=value`). */
const UNSUPPORTED = new Map([
  ["--use-bundled-ca", false],
  ["--use-openssl-ca", false],
  ["--enable-fips", false],
  ["--force-fips", false],
  ["--openssl-config", true],
  ["--secure-heap", true],
  ["--secure-heap-min", true],
  ["--experimental-policy", true],
]);

/** Pure: NODE_OPTIONS without what Electron rejects. */
export function electronNodeOptions(value = "") {
  const tokens = value.split(/\s+/).filter(Boolean);
  const kept = [];
  for (let i = 0; i < tokens.length; i++) {
    const [name, inline] = tokens[i].split("=", 2);
    if (!UNSUPPORTED.has(name)) kept.push(tokens[i]);
    else if (UNSUPPORTED.get(name) && inline === undefined) i++; // its value is the next token
  }
  return kept.join(" ");
}

/** The environment for an Electron process: like `env`, with NODE_OPTIONS cleaned (or unset when nothing's left). */
export function electronEnv(env = process.env) {
  const out = { ...env };
  const options = electronNodeOptions(env.NODE_OPTIONS ?? "");
  if (options) out.NODE_OPTIONS = options;
  else delete out.NODE_OPTIONS;
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd) {
    console.error("usage: node scripts/electron-env.mjs <command> [args…]");
    process.exit(2);
  }
  const child = spawn(cmd, args, { stdio: "inherit", env: electronEnv() });
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
  child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
}
