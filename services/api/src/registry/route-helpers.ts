// Shared pieces of the registry routes: the :id param and "load the agent or 404".
import { z } from "zod";
import { AGENT_ID_RE } from "@w4/events";
import type { Queryable } from "../db/connection.js";
import { notFound } from "../http/errors.js";
import { agentById, type AgentRow } from "./repo.js";

export const IdParam = z.object({ id: z.string().regex(AGENT_ID_RE, "invalid id") });

/** The agent with this id, or a 404 "Agent not found.". */
export async function requireAgent(sql: Queryable, id: string): Promise<AgentRow> {
  const row = await agentById(sql, id);
  if (!row) throw notFound("Agent not found.");
  return row;
}
