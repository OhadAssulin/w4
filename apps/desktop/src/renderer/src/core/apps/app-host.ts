// MCP Apps host for one app instance: AppBridge (no MCP client) over postMessage.
// Tool calls travel to the owning agent as w4.app.call room events; shared
// state arrives as w4.app.update events and is pushed as tool results.
import { AppBridge, PostMessageTransport, type McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { AppCard, ToolResult } from "@w4/events";
import { config } from "../config";
import { callAppTool } from "../matrix/messages";
import type { AppState } from "../types";

export interface AppHostDeps {
  roomId: string;
  appEventId: string;
  card: AppCard;
  agent: string;
  context: () => McpUiHostContext;
  onOpenLink: (url: string) => void;
  onMessage: (text: string) => Promise<void>;
  onSize?: (height: number) => void;
  onError?: (message: string) => void;
}

export const HOST_STYLES: McpUiHostContext["styles"] = {
  variables: {
    "--font-sans": '"DM Sans Variable", -apple-system, system-ui, sans-serif',
    "--color-text-primary": "#292630",
    "--color-text-secondary": "#68616f",
    "--color-background-primary": "#ffffff",
    "--color-background-secondary": "#f8f6f9",
    "--color-border-primary": "#e5e0e9",
    "--color-ring-primary": "#6b4e8f",
    "--border-radius-md": "8px",
    "--border-radius-lg": "10px",
  } as never,
};

export class AppHost {
  private bridge: AppBridge | null = null;
  private initialized = false;
  private version = -1;
  private pending: AppState | null = null;
  private disposed = false;

  constructor(private deps: AppHostDeps) {}

  async attach(iframe: HTMLIFrameElement, src: string): Promise<void> {
    const win = iframe.contentWindow;
    if (!win) throw new Error("App frame is not ready");
    const d = this.deps;
    const bridge = new AppBridge(
      null,
      { name: "W4", version: config.appVersion },
      { openLinks: {}, serverTools: {}, logging: {}, message: { text: {} } },
      { hostContext: d.context() },
    );
    bridge.oncalltool = async (params) => {
      try {
        const result = await callAppTool(d.roomId, d.appEventId, d.agent, params.name, params.arguments ?? {});
        return result as never;
      } catch (err) {
        const message = (err as Error).message;
        d.onError?.(message);
        return { content: [{ type: "text", text: message }], isError: true } as never;
      }
    };
    bridge.onmessage = async (params) => {
      const text = params.content
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("\n")
        .trim();
      if (text) await d.onMessage(text);
      return {};
    };
    bridge.onopenlink = async ({ url }) => {
      // Websites, and W4 conversations (w4://room/…; matrix.to links are https).
      if (!/^https?:\/\//i.test(url) && !/^w4:\/\/room\//i.test(url)) return { isError: true };
      d.onOpenLink(url);
      return {};
    };
    bridge.onrequestdisplaymode = async ({ mode }) => ({ mode: mode === "fullscreen" ? "fullscreen" : "inline" });
    bridge.onsizechange = ({ height }) => {
      if (typeof height === "number") d.onSize?.(height);
    };
    bridge.onloggingmessage = (p) => console.debug(`[app ${d.card.title}]`, p.data);
    bridge.oninitialized = () => {
      this.initialized = true;
      void bridge.sendToolInput({ arguments: d.card.toolInput ?? {} });
      if (this.pending) this.push(this.pending);
    };
    this.bridge = bridge;
    await bridge.connect(new PostMessageTransport(win, win));
    if (this.disposed) return;
    iframe.src = src;
  }

  /** Push the newest shared state (ignores versions we already delivered). */
  pushState(state: AppState | undefined): void {
    if (!state) return;
    if (!this.initialized) {
      if (!this.pending || state.version >= this.pending.version) this.pending = state;
      return;
    }
    this.push(state);
  }

  private push(state: AppState): void {
    if (state.version <= this.version || !this.bridge) return;
    this.version = state.version;
    void this.bridge.sendToolResult(state.result as ToolResult as never).catch(() => undefined);
  }

  updateContext(patch: McpUiHostContext): void {
    if (!this.bridge || !this.initialized) return;
    void Promise.resolve(this.bridge.sendHostContextChange(patch)).catch(() => undefined);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    const bridge = this.bridge;
    this.bridge = null;
    if (!bridge) return;
    if (this.initialized) await Promise.race([bridge.teardownResource({}), new Promise((r) => setTimeout(r, 300))]).catch(() => undefined);
    await bridge.close().catch(() => undefined);
  }
}
