// Generic Streamable HTTP MCP client capability. Tools are listed (cached)
// and called on the server; tools that declare an MCP Apps UI resource
// (`_meta.ui.resourceUri`) get their ui:// resource fetched for app cards.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { CapabilityManifest, ToolResult } from "@w4/events";
import type { Logger } from "@w4/agent-sdk";
import { textResult, type Capability, type CapabilityTool, type UiResource } from "./types.js";

const TOOLS_TTL_MS = 5 * 60_000;
const CALL_TIMEOUT_MS = 60_000;

interface McpToolLike {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
}

/** MCP Apps puts the UI resource at `_meta.ui.resourceUri` (older servers: `_meta["ui/resourceUri"]`). */
export function uiResourceUriOf(tool: McpToolLike): string | undefined {
  const meta = tool._meta ?? {};
  const ui = meta.ui as { resourceUri?: unknown } | undefined;
  const uri = ui?.resourceUri ?? meta["ui/resourceUri"];
  return typeof uri === "string" && uri.startsWith("ui://") ? uri : undefined;
}

export class McpCapability implements Capability {
  private client: Client | null = null;
  private connecting: Promise<Client> | null = null;
  private tools: { at: number; list: CapabilityTool[] } | null = null;

  constructor(
    readonly manifest: CapabilityManifest,
    private readonly log: Logger,
  ) {}

  get id(): string {
    return this.manifest.id;
  }

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    this.connecting ??= (async () => {
      const transport = new StreamableHTTPClientTransport(new URL(this.manifest.mcpUrl), {
        requestInit: { headers: this.manifest.headers },
      });
      const client = new Client({ name: "web4-agent-gateway", version: "0.1.0" });
      await client.connect(transport);
      this.client = client;
      this.log.info("connected to MCP server", { capability: this.id });
      return client;
    })().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async reset(): Promise<void> {
    const c = this.client;
    this.client = null;
    await c?.close().catch(() => undefined);
  }

  /** One reconnect attempt on failure (servers restart, sessions expire). */
  private async withClient<T>(fn: (c: Client) => Promise<T>): Promise<T> {
    try {
      return await fn(await this.connect());
    } catch (err) {
      this.log.warn("MCP call failed, reconnecting once", { capability: this.id, error: String((err as Error)?.message ?? err) });
      await this.reset();
      return fn(await this.connect());
    }
  }

  async listTools(): Promise<CapabilityTool[]> {
    if (this.tools && Date.now() - this.tools.at < TOOLS_TTL_MS) return this.tools.list;
    const res = await this.withClient((c) => c.listTools());
    const list = (res.tools as McpToolLike[]).map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description ?? t.title ?? t.name,
      inputSchema: t.inputSchema ?? { type: "object", properties: {} },
      uiResourceUri: uiResourceUriOf(t),
    }));
    this.tools = { at: Date.now(), list };
    return list;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    try {
      const res = await this.withClient((c) => c.callTool({ name, arguments: args }, { timeout: CALL_TIMEOUT_MS }));
      return {
        content: (res.content ?? []) as ToolResult["content"],
        ...(res.structuredContent ? { structuredContent: res.structuredContent as Record<string, unknown> } : {}),
        ...(res.isError ? { isError: true } : {}),
      };
    } catch (err) {
      return textResult(`The ${this.manifest.name} capability failed: ${String((err as Error)?.message ?? err)}`, undefined, true);
    }
  }

  async readResource(uri: string): Promise<UiResource | null> {
    const res = await this.withClient((c) => c.readResource({ uri }));
    for (const item of res.contents ?? []) {
      const c = item as { text?: string; blob?: string; mimeType?: string; _meta?: Record<string, unknown> };
      const html = c.text ?? (c.blob ? Buffer.from(c.blob, "base64").toString("utf8") : undefined);
      if (!html) continue;
      const ui = (c._meta?.ui ?? {}) as { csp?: { connectDomains?: string[]; resourceDomains?: string[] } };
      return { html, mimeType: c.mimeType ?? "text/html;profile=mcp-app", csp: ui.csp };
    }
    return null;
  }

  async close(): Promise<void> {
    await this.reset();
  }
}
