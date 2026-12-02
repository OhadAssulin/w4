// What people see while a hosted agent works: tool → short label (+ detail).
import { partialJsonString } from "./reply-stream.js";

const LABELS: Record<string, string> = {
  web_search: "Searching the web",
  web_fetch: "Reading a web page",
  create_app: "Building an app",
  update_app: "Updating the app",
  propose_mandate: "Preparing a spending request",
  request_approval: "Asking for approval",
  record_spend: "Recording a purchase",
  code_execution: "Running code",
};

/** Label and detail for a tool, from its (possibly partial) JSON input. */
export function toolActivity(name: string, json = ""): { label: string; detail?: string } {
  const label = LABELS[name] ?? `Using ${name.replace(/^w4_|^mcp__/, "").replace(/[_-]+/g, " ")}`;
  const detail = partialJsonString(json, "query") ?? partialJsonString(json, "title") ?? partialJsonString(json, "url") ?? undefined;
  return detail && detail.length >= 3 ? { label, detail: detail.slice(0, 120) } : { label };
}
