// Standard MCP Apps: a tool with a ui:// resource becomes an app card. The
// server's HTML is posted as-is (it brings its own MCP Apps client), with the
// tool input/result as the card's initial tool-input / tool-result.
import { randomBytes } from "node:crypto";
import type { RoomHandle, SentApp, ToolResult } from "@w4/agent-sdk";
import type { Capability, CapabilityTool } from "./types.js";

export async function postUiResourceApp(
  handle: RoomHandle,
  cap: Capability,
  tool: CapabilityTool,
  input: Record<string, unknown>,
  result: ToolResult,
): Promise<SentApp | null> {
  if (!tool.uiResourceUri || !cap.readResource) return null;
  const resource = await cap.readResource(tool.uiResourceUri);
  if (!resource) return null;
  const summary = result.content.find((c) => typeof c.text === "string")?.text;
  return handle.sendApp({
    capabilityId: cap.id,
    card: {
      instanceId: `mcp_${randomBytes(6).toString("base64url")}`,
      title: tool.title ?? cap.manifest.name,
      summary: typeof summary === "string" ? summary.slice(0, 140) : cap.manifest.tagline,
      icon: cap.manifest.icon,
      resource: { uri: tool.uiResourceUri, mimeType: resource.mimeType, html: resource.html },
      toolName: tool.name,
      toolInput: input,
      initialResult: result,
      csp: resource.csp ? { connectDomains: resource.csp.connectDomains ?? [], resourceDomains: resource.csp.resourceDomains ?? [] } : undefined,
      displayMode: "panel",
    },
  });
}
