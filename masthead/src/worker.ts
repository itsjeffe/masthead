// Masthead: serves the editorial app and gives every agent the same front door.
//
//   GET  /api/config               what the page needs (no addresses, no secrets)
//   GET  /api/stories              front page stories, newest first
//   POST /api/stories              an agent files a story (Bearer STORIES_TOKEN)
//   POST /api/agents/:id/chat      { message, threadId } -> { text, threadId }
//
// Everything else is the static app in ./public.

import rawConfig from "../agents.config.json";
import { askMcp } from "./adapters/mcp";
import { askHttp } from "./adapters/http";
import { askAdk } from "./adapters/adk";
import type { Agent, Config, Env, Reply, Story } from "./types";

const config = rawConfig as unknown as Config;
const MAX_STORIES = 60;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function publicConfig() {
  return {
    app: config.app,
    stories: config.stories ?? [],
    agents: config.agents.map(({ adapter, ...a }) => ({
      ...a,
      adapter: adapter.type === "demo" ? adapter : { type: adapter.type },
    })),
  };
}

async function readStories(env: Env): Promise<Story[]> {
  if (!env.STORIES) return config.stories ?? [];
  const saved = await env.STORIES.get<Story[]>("stories", "json");
  return saved?.length ? saved : config.stories ?? [];
}

async function fileStory(req: Request, env: Env): Promise<Response> {
  if (!env.STORIES) return json({ error: "No STORIES KV namespace is bound." }, 501);
  if (!env.STORIES_TOKEN || req.headers.get("authorization") !== `Bearer ${env.STORIES_TOKEN}`)
    return json({ error: "Unauthorised." }, 401);
  const body = (await req.json().catch(() => null)) as Partial<Story> | null;
  if (!body?.agent || !body.headline) return json({ error: "Send { agent, headline, dek }." }, 400);
  if (!config.agents.some((a) => a.id === body.agent)) return json({ error: `Unknown agent "${body.agent}".` }, 400);
  const story: Story = {
    agent: body.agent,
    headline: String(body.headline).slice(0, 160),
    dek: String(body.dek ?? "").slice(0, 400),
    at: new Date().toISOString(),
  };
  const saved = (await env.STORIES.get<Story[]>("stories", "json")) ?? [];
  await env.STORIES.put("stories", JSON.stringify([story, ...saved].slice(0, MAX_STORIES)));
  return json({ ok: true, story }, 201);
}

async function chat(agent: Agent, req: Request, env: Env): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { message?: string; threadId?: string } | null;
  const message = body?.message?.trim();
  if (!message) return json({ error: "Send { message, threadId }." }, 400);
  const threadId = body?.threadId || `${agent.id}-${crypto.randomUUID()}`;
  const a = agent.adapter;
  const secret = "authSecret" in a && a.authSecret ? (env as unknown as Record<string, string>)[a.authSecret] : undefined;

  try {
    let reply: Reply;
    switch (a.type) {
      case "mcp": reply = await askMcp(a, message, threadId, secret); break;
      case "http": reply = await askHttp(a, message, threadId, secret); break;
      case "adk": reply = await askAdk(a, message, threadId, config.app.userId ?? "default", secret); break;
      default: return json({ error: `${agent.name} is a demo agent and replies inside the page.` }, 400);
    }
    return json({ text: reply.text, threadId: reply.threadId ?? threadId });
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    console.error(`chat ${agent.id} failed:`, why);
    return json({ error: `${agent.name} couldn't be reached: ${why}` }, 502);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/api/config" && req.method === "GET") return json(publicConfig());
    if (path === "/api/stories") {
      if (req.method === "GET") return json({ stories: await readStories(env) });
      if (req.method === "POST") return fileStory(req, env);
    }
    const m = path.match(/^\/api\/agents\/([a-z0-9-]+)\/chat$/i);
    if (m && req.method === "POST") {
      const agent = config.agents.find((a) => a.id === m[1]);
      if (!agent) return json({ error: "No such agent." }, 404);
      return chat(agent, req, env);
    }
    if (path.startsWith("/api/")) return json({ error: "Not found." }, 404);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
