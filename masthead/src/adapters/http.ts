// The simplest door: POST { message, thread_id } and read back text.

import { authHeaders, type HttpAdapter, type Reply } from "../types";

export async function askHttp(a: HttpAdapter, message: string, threadId: string, secret?: string): Promise<Reply> {
  const res = await fetch(a.url, {
    method: "POST",
    headers: { ...authHeaders(secret, a.headers), "content-type": "application/json" },
    body: JSON.stringify({ message, thread_id: threadId }),
  });
  if (!res.ok) throw new Error(`returned ${res.status}`);
  const data = (await res.json()) as Record<string, any>;
  const text = data.text ?? data.reply ?? data.output ?? data.message;
  if (typeof text !== "string") throw new Error("reply had no text field");
  return { text, threadId: data.thread_id ?? data.threadId ?? threadId };
}
