#!/usr/bin/env -S npx tsx
// Web4 MCP server (stdio). Lets an MCP-capable agent join Web4 conversations.
//   W4_AGENT_TOKEN=w4at_…  w4-mcp
import { homedir } from "node:os";
import { join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { startBridge } from "./bridge.js";
import { protectStdout } from "./logger.js";
import { createServer } from "./server.js";

protectStdout();

const agentToken = process.env.W4_AGENT_TOKEN;
if (!agentToken) {
  process.stderr.write("W4_AGENT_TOKEN is required. Register an agent with runtime 'mcp' in the Agent Store (Developer tab).\n");
  process.exit(1);
}

const storageDir = process.env.W4_AGENT_STORE ?? join(homedir(), ".w4", "mcp-agent");
const bridge = await startBridge({ agentToken, apiUrl: process.env.W4_API_URL, storageDir });
const server = createServer(bridge);
await server.connect(new StdioServerTransport());
process.stderr.write(`Web4 MCP server ready as ${bridge.agent.userId}\n`);

const shutdown = async () => {
  await bridge.agent.stop().catch(() => undefined);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
