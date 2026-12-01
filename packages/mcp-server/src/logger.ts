// stdout is the MCP protocol channel, so every log line goes to stderr.
import type { Logger, LogFields } from "@w4/agent-sdk";

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export function stderrLogger(base: LogFields = {}, min: Level = envLevel()): Logger {
  const write = (lvl: Level, msg: string, fields?: LogFields) => {
    if (ORDER[lvl] < ORDER[min]) return;
    const extras = Object.entries({ ...base, ...fields })
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
      .join(" ");
    process.stderr.write(`${new Date().toISOString().slice(11, 23)} ${lvl.toUpperCase().padEnd(5)} ${msg}${extras ? "  " + extras : ""}\n`);
  };
  return {
    debug: (m, f) => write("debug", m, f),
    info: (m, f) => write("info", m, f),
    warn: (m, f) => write("warn", m, f),
    error: (m, f) => write("error", m, f),
    child: (fields) => stderrLogger({ ...base, ...fields }, min),
  };
}

function envLevel(): Level {
  const v = process.env.W4_LOG_LEVEL;
  return v === "debug" || v === "warn" || v === "error" ? v : "info";
}

/** Libraries sometimes console.log; never let that corrupt the protocol stream. */
export function protectStdout(): void {
  console.log = (...args: unknown[]) => console.error(...args);
  console.info = (...args: unknown[]) => console.error(...args);
  console.debug = (...args: unknown[]) => console.error(...args);
}
