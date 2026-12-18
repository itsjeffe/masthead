// Copies agents.config.json into public/index.html so the page also works
// on its own (preview mode, with no Worker behind it). Run before deploying.
import { readFileSync, writeFileSync } from "node:fs";

const cfg = JSON.parse(readFileSync(new URL("../agents.config.json", import.meta.url), "utf8"));
// The page only needs what it shows. Addresses and secret names stay server side.
const pub = {
  app: cfg.app,
  stories: cfg.stories ?? [],
  agents: cfg.agents.map(({ adapter = {}, ...a }) => ({
    ...a,
    adapter: adapter.type === "demo" ? adapter : { type: adapter.type },
  })),
};
const page = new URL("../public/index.html", import.meta.url);
const html = readFileSync(page, "utf8");
const json = JSON.stringify(pub).replace(/</g, "\\u003c");
const out = html.replace(
  /<script type="application\/json" id="seed">[\s\S]*?<\/script>/,
  () => `<script type="application/json" id="seed">${json}</script>`
);
if (out === html && !html.includes(json)) throw new Error("seed block not found in public/index.html");
writeFileSync(page, out);
console.log(`Embedded ${pub.agents.length} agents and ${pub.stories.length} stories into public/index.html`);
