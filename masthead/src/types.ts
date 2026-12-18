export interface Env {
  ASSETS: Fetcher;
  STORIES?: KVNamespace;
  STORIES_TOKEN?: string;
  // Plus one secret per agent, named by that agent's adapter.authSecret.
}

export interface DemoAdapter {
  type: "demo";
  replies?: { match: string[]; text: string }[];
  fallback?: string;
}

/** Any MCP server over streamable HTTP that has a chat-style tool. */
export interface McpAdapter {
  type: "mcp";
  url: string;
  tool?: string;          // default "chat"
  messageArg?: string;    // default "input"
  threadArg?: string;     // default "thread_id"; set to "" if the tool has none
  args?: Record<string, unknown>;
  authSecret?: string;    // name of a Worker secret sent as a Bearer token
  headers?: Record<string, string>;
}

/** A plain JSON endpoint: POST { message, thread_id } -> { text | reply | output }. */
export interface HttpAdapter {
  type: "http";
  url: string;
  authSecret?: string;
  headers?: Record<string, string>;
}

/** An ADK agent served by `adk api_server` (for example on Cloud Run). */
export interface AdkAdapter {
  type: "adk";
  url: string;            // base URL of the api_server
  app: string;            // the ADK app name
  authSecret?: string;
  headers?: Record<string, string>;
}

export type Adapter = DemoAdapter | McpAdapter | HttpAdapter | AdkAdapter;

export interface Agent {
  id: string;
  name: string;
  role: string;
  color: string;
  intro?: string;
  voice?: { rate?: number; pitch?: number; prefer?: string[] };
  adapter: Adapter;
}

export interface Story {
  agent: string;
  headline: string;
  dek?: string;
  at?: string;
  minutesAgo?: number;
}

export interface Config {
  app: { name: string; tagline?: string; userId?: string };
  agents: Agent[];
  stories?: Story[];
}

export interface Reply {
  text: string;
  threadId?: string;
}

export function authHeaders(secret?: string, extra?: Record<string, string>): Record<string, string> {
  return { ...(extra ?? {}), ...(secret ? { authorization: `Bearer ${secret}` } : {}) };
}
