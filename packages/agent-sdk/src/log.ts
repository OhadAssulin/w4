// Structured logging. Pretty lines for humans by default, JSON lines with
// W4_LOG_FORMAT=json. Never log message content or secrets at info level.
import { LogLevel, LogService } from "@vector-im/matrix-bot-sdk";

export type LogLevelName = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

const ORDER: Record<LogLevelName, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function envLevel(): LogLevelName {
  const v = (process.env.W4_LOG_LEVEL ?? "info").toLowerCase();
  return v in ORDER ? (v as LogLevelName) : "info";
}

/** An error's message, or the thrown value itself as text. */
export function errorText(err: unknown): string {
  return String((err as Error)?.message ?? err);
}

export function errorFields(err: unknown): LogFields {
  if (err instanceof Error) {
    const e = err as Error & { statusCode?: number; errcode?: string; body?: unknown };
    return { error: e.message, ...(e.errcode ? { errcode: e.errcode } : {}), ...(e.statusCode ? { status: e.statusCode } : {}) };
  }
  if (typeof err === "object" && err !== null) {
    const e = err as { statusCode?: number; body?: { errcode?: string; error?: string } };
    return { error: e.body?.error ?? JSON.stringify(err).slice(0, 300), errcode: e.body?.errcode, status: e.statusCode };
  }
  return { error: String(err) };
}

export function createLogger(base: LogFields = {}, level: LogLevelName = envLevel()): Logger {
  const json = process.env.W4_LOG_FORMAT === "json";
  const write = (lvl: LogLevelName, msg: string, fields?: LogFields) => {
    if (ORDER[lvl] < ORDER[level]) return;
    const all = { ...base, ...fields };
    if (json) {
      const line = JSON.stringify({ ts: new Date().toISOString(), level: lvl, msg, ...all });
      (lvl === "error" || lvl === "warn" ? process.stderr : process.stdout).write(line + "\n");
      return;
    }
    const { agent, ...rest } = all;
    const extras = Object.entries(rest)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
      .join(" ");
    const tag = agent ? `[${String(agent)}] ` : "";
    const time = new Date().toISOString().slice(11, 23);
    const line = `${time} ${lvl.toUpperCase().padEnd(5)} ${tag}${msg}${extras ? "  " + extras : ""}`;
    (lvl === "error" || lvl === "warn" ? console.error : console.log)(line);
  };
  return {
    debug: (m, f) => write("debug", m, f),
    info: (m, f) => write("info", m, f),
    warn: (m, f) => write("warn", m, f),
    error: (m, f) => write("error", m, f),
    child: (fields) => createLogger({ ...base, ...fields }, level),
  };
}

let bridged = false;

/** Route matrix-bot-sdk's own logging through ours, quietly (warnings and up). */
export function bridgeMatrixLogs(log: Logger): void {
  if (bridged) return;
  bridged = true;
  const fmt = (parts: unknown[]) =>
    parts
      .map((p) => (p instanceof Error ? p.message : typeof p === "string" ? p : JSON.stringify(errorFields(p))))
      .join(" ")
      .slice(0, 500);
  const verbose = process.env.W4_MATRIX_LOGS === "debug";
  LogService.setLevel(verbose ? LogLevel.DEBUG : LogLevel.WARN);
  LogService.setLogger({
    trace: () => undefined,
    debug: (module: string, ...parts: unknown[]) => log.debug(fmt(parts), { module }),
    info: (module: string, ...parts: unknown[]) => log.debug(fmt(parts), { module }),
    warn: (module: string, ...parts: unknown[]) => log.warn(fmt(parts), { module }),
    error: (module: string, ...parts: unknown[]) => {
      const text = fmt(parts);
      // Expected noise: undecryptable history (sent before we joined) and
      // 404s the SDK probes for (e.g. missing account data).
      if (/Decryption error|decrypt|M_NOT_FOUND/i.test(text)) log.debug(text, { module });
      else log.error(text, { module });
    },
  });
}
