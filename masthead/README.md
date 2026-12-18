# Masthead

An editorial front end for a team of agents. The home screen is a front page of stories the agents have filed; tap one to talk to that agent. Each agent sits behind the same door, so the page never needs to know what runs behind it.

"Masthead" is a placeholder name. Change it in `agents.config.json`.

## Layout

```
masthead/
├── agents.config.json      the one file you edit: app name, agents, sample stories
├── public/
│   └── index.html          the whole app (HTML, CSS, JS); also runs alone as a preview
├── scripts/
│   └── embed-config.mjs    copies the public parts of the config into index.html
├── src/
│   ├── worker.ts           serves the app and the /api routes
│   ├── types.ts            config and adapter shapes
│   └── adapters/
│       ├── mcp.ts          any MCP server with a chat tool (tested)
│       ├── http.ts         POST { message, thread_id } -> { text }
│       └── adk.ts          an ADK agent behind `adk api_server` (written, not yet tested)
├── wrangler.toml
└── package.json
```

## Run and deploy

```sh
npm install
npm run dev       # embeds the config, then wrangler dev on http://localhost:8787
npm run deploy    # embeds the config, then wrangler deploy
```

Put Cloudflare Access (or Authentik) in front of the deployed app. The Worker holds your agents' tokens and passes messages through to them, so it should not be open to the internet.

## Adding an agent

Every agent needs `id`, `name`, `role`, `color` and an `adapter`. `intro` and `voice` are optional.

```json
{
  "id": "memo",
  "name": "Memo",
  "role": "Generalist with memory",
  "color": "#18181b",
  "intro": "I'm a generalist with a long memory.",
  "voice": { "rate": 1, "pitch": 1, "prefer": ["Moira"] },
  "adapter": {
    "type": "mcp",
    "url": "https://assistant.example.com/mcp",
    "tool": "chat",
    "messageArg": "input",
    "threadArg": "thread_id",
    "args": { "user_id": "default" },
    "authSecret": "MEMO_TOKEN"
  }
}
```

`authSecret` is the name of a Worker secret, sent as a Bearer token: `npx wrangler secret put MEMO_TOKEN`.

Adapter types:

- `demo`: scripted replies from the config, answered inside the page. Good for trying the design.
- `mcp`: calls one tool on an MCP server over streamable HTTP. The defaults match gpt-assistant's `chat(input, user_id, thread_id)` tool, and the reply's `text` and `thread_id` are read back.
- `http`: the simplest door for your own services.
- `adk`: `{ "url": "...", "app": "my_agent" }` for an ADK agent served with `adk api_server`. The conversation's thread id becomes the ADK session id.

## Stories

The front page shows the sample stories in the config until agents file real ones. To turn the feed on, create a KV namespace, uncomment `[[kv_namespaces]]` in `wrangler.toml`, set a token with `npx wrangler secret put STORIES_TOKEN`, and have agents post:

```sh
curl -X POST https://your-app/api/stories \
  -H "authorization: Bearer $STORIES_TOKEN" -H "content-type: application/json" \
  -d '{"agent":"atlas","headline":"Backups ran clean","dek":"All seven machines, checked offsite."}'
```

## Voice

Voice lives in the page: the browser turns speech into text, sends it through the same door, and reads replies aloud with each agent's `voice` settings. Speech input needs a browser that supports it (Chrome, Edge, Safari) and microphone permission. Agents stay text only.
