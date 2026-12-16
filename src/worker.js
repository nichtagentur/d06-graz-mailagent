import { runChat } from "./chat.js";

const MAX_BODY = 20_000; // bytes
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cache-Control": "no-store",
};

// Second limit inside the isolate: the Cloudflare rate-limit binding did not trigger in the live test.
const PER_MINUTE = 10;
const seen = new Map(); // ip -> timestamps of the last minute
function overLimit(ip, now = Date.now()) {
  const recent = (seen.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  seen.set(ip, recent);
  if (seen.size > 5000) seen.clear(); // keep memory bounded
  return recent.length > PER_MINUTE;
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS },
  });

async function handleChat(request, env, url) {
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  // Only our own page: JSON content type (blocks simple cross-site text/plain posts) and no foreign Origin.
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
    return json({ error: "application/json only" }, 415);
  }
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return json({ error: "forbidden" }, 403);
  if (request.headers.get("Sec-Fetch-Site") === "cross-site") return json({ error: "forbidden" }, 403);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (overLimit(ip) || (env.LIMITER && !(await env.LIMITER.limit({ key: ip })).success)) {
    return json({ reply: "Zu viele Anfragen, bitte kurz warten.", trips: [] }, 429);
  }

  if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY) return json({ error: "too large" }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: "too large" }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad json" }, 400);
  }
  if (!body || typeof body !== "object") return json({ error: "bad body" }, 400);

  const list = Array.isArray(body.messages) ? body.messages.slice(-10) : [{ role: "user", content: body.message }];
  const history = list
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }));
  if (!history.length || history.at(-1).role !== "user") return json({ error: "no message" }, 400);

  try {
    return json(await runChat(history, { apiKey: env.OPENROUTER_API_KEY }));
  } catch (e) {
    console.error("chat failed", e); // visible in wrangler tail, never sent to the client
    return json({ reply: "Da ist gerade etwas schiefgegangen, bitte nochmal versuchen.", trips: [] }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/chat") return handleChat(request, env, url);
    return env.ASSETS.fetch(request);
  },
};
