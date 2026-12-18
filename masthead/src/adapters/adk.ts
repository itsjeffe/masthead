// An ADK agent behind `adk api_server` (local, or deployed to Cloud Run).
// The thread id doubles as the ADK session id, so memory follows the conversation.
// For a Cloud Run service that requires Google sign-in, put an identity token
// (or a proxy that adds one) in front; authSecret is sent as a Bearer token.

import { authHeaders, type AdkAdapter, type Reply } from "../types";

export async function askAdk(a: AdkAdapter, message: string, threadId: string, userId: string, secret?: string): Promise<Reply> {
  const base = a.url.replace(/\/$/, "");
  const headers = { ...authHeaders(secret, a.headers), "content-type": "application/json" };
  const session = `${base}/apps/${encodeURIComponent(a.app)}/users/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(threadId)}`;

  // Create the session the first time; an existing one answers 200 on GET.
  const existing = await fetch(session, { headers });
  if (!existing.ok) {
    const made = await fetch(session, { method: "POST", headers, body: "{}" });
    if (!made.ok && made.status !== 409) throw new Error(`could not open a session (${made.status})`);
  }

  const res = await fetch(`${base}/run`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      appName: a.app,
      userId,
      sessionId: threadId,
      newMessage: { role: "user", parts: [{ text: message }] },
    }),
  });
  if (!res.ok) throw new Error(`run returned ${res.status}`);
  const events = (await res.json()) as any[];
  const text = events
    .filter((e) => e?.content?.role !== "user" && Array.isArray(e?.content?.parts))
    .flatMap((e) => e.content.parts.map((p: any) => p.text).filter(Boolean))
    .pop();
  if (!text) throw new Error("the agent finished without a text reply");
  return { text, threadId };
}
