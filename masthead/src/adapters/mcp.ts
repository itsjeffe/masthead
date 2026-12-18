// Talks to an MCP server over streamable HTTP and calls one chat-style tool.
// Each message opens a short session: initialize, initialized, tools/call, close.
// Fine for a personal app; keep the session open per thread if latency matters.

import { authHeaders, type McpAdapter, type Reply } from "../types";

const PROTOCOL = "2025-06-18";

interface RpcMessage {
  id?: number;
  result?: any;
  error?: { code: number; message: string };
}

async function readRpc(res: Response, id: number): Promise<RpcMessage> {
  const type = res.headers.get("content-type") ?? "";
  const body = await res.text();
  if (type.includes("text/event-stream")) {
    // Server-sent events: find the data line that answers our request id.
    for (const block of body.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      const msg = JSON.parse(data) as RpcMessage;
      if (msg.id === id) return msg;
    }
    throw new Error(`no answer to request ${id} in the event stream`);
  }
  return JSON.parse(body) as RpcMessage;
}

function textFrom(result: any): { text: string; threadId?: string } {
  const pick = (o: any) =>
    o && typeof o === "object"
      ? { text: o.text ?? o.reply ?? o.output ?? o.result?.text, threadId: o.thread_id ?? o.threadId ?? o.result?.thread_id }
      : null;

  const structured = pick(result?.structuredContent);
  if (structured?.text != null) return { text: String(structured.text), threadId: structured.threadId };

  const parts: string[] = (result?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text);
  for (const p of parts) {
    try {
      const parsed = pick(JSON.parse(p));
      if (parsed?.text != null) return { text: String(parsed.text), threadId: parsed.threadId };
    } catch {
      /* plain text, handled below */
    }
  }
  return { text: parts.join("\n\n") };
}

export async function askMcp(a: McpAdapter, message: string, threadId: string, secret?: string): Promise<Reply> {
  const base = {
    ...authHeaders(secret, a.headers),
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  let session: string | null = null;
  const post = (payload: unknown) =>
    fetch(a.url, {
      method: "POST",
      headers: { ...base, ...(session ? { "mcp-session-id": session, "mcp-protocol-version": PROTOCOL } : {}) },
      body: JSON.stringify(payload),
    });

  const init = await post({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "masthead", version: "0.1.0" } },
  });
  if (!init.ok) throw new Error(`initialize returned ${init.status}`);
  session = init.headers.get("mcp-session-id");
  const hello = await readRpc(init, 1);
  if (hello.error) throw new Error(hello.error.message);

  await post({ jsonrpc: "2.0", method: "notifications/initialized" });

  const args: Record<string, unknown> = { ...(a.args ?? {}), [a.messageArg ?? "input"]: message };
  const threadArg = a.threadArg ?? "thread_id";
  if (threadArg) args[threadArg] = threadId;

  try {
    const res = await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: a.tool ?? "chat", arguments: args } });
    if (!res.ok) throw new Error(`tools/call returned ${res.status}`);
    const msg = await readRpc(res, 2);
    if (msg.error) throw new Error(msg.error.message);
    const out = textFrom(msg.result);
    if (msg.result?.isError) throw new Error(out.text || "the tool reported an error");
    return { text: out.text, threadId: out.threadId ?? threadId };
  } finally {
    if (session) fetch(a.url, { method: "DELETE", headers: { ...base, "mcp-session-id": session } }).catch(() => {});
  }
}
