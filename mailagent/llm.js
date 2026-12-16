// Small OpenRouter JSON call shared by both mail-agent steps.
export const MODEL = "deepseek/deepseek-v4.1-flash-1017";

export async function askJson(messages, { apiKey, fetchFn = fetch, maxTokens = 500 }) {
  const r = await fetchFn("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "d06-graz-mailagent" },
    body: JSON.stringify({ model: MODEL, messages, max_tokens: maxTokens, temperature: 0.1, response_format: { type: "json_object" } }),
  });
  if (!r.ok) throw new Error(`openrouter ${r.status}`);
  const content = (await r.json()).choices?.[0]?.message?.content || "";
  try {
    return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
}

// Model output and mail data are untrusted: no control chars, no markup, short.
export const clean = (s, max = 80) =>
  typeof s === "string" ? s.replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";
