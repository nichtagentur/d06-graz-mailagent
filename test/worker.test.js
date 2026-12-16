import { describe, it, expect, vi, afterEach } from "vitest";
import worker from "../src/worker.js";

const URL0 = "https://d06-graz-oeffi-chat.nichtagentur.workers.dev/api/chat";
const env = (limitOk = true) => ({
  OPENROUTER_API_KEY: "k",
  ASSETS: { fetch: async () => new Response("asset") },
  LIMITER: { limit: async () => ({ success: limitOk }) },
});
const req = (body, headers = {}, method = "POST") =>
  new Request(URL0, { method, body, headers: { "Content-Type": "application/json", ...headers } });

afterEach(() => vi.unstubAllGlobals());

describe("worker /api/chat guards (security report)", () => {
  it("rejects text/plain cross-site posts with 415", async () => {
    const r = await worker.fetch(req('{"message":"x"}', { "Content-Type": "text/plain" }), env());
    expect(r.status).toBe(415);
  });
  it("rejects a foreign Origin with 403", async () => {
    const r = await worker.fetch(req('{"message":"x"}', { Origin: "https://evil.example" }), env());
    expect(r.status).toBe(403);
  });
  it("answers 429 when the rate limit is hit", async () => {
    const r = await worker.fetch(req('{"message":"x"}'), env(false));
    expect(r.status).toBe(429);
  });
  it("rejects bodies over 20 KB with 413", async () => {
    const r = await worker.fetch(req(JSON.stringify({ message: "a".repeat(25000) })), env());
    expect(r.status).toBe(413);
  });
  it("answers 400, not 500, for a null body", async () => {
    const r = await worker.fetch(req("null"), env());
    expect(r.status).toBe(400);
    const r2 = await worker.fetch(req('{"messages":[null,1,"x"]}'), env());
    expect(r2.status).toBe(400);
  });
  it("does not leak internal error messages", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 402 }));
    const r = await worker.fetch(req('{"message":"Jakominiplatz zum Hbf"}'), env());
    const body = await r.json();
    expect(r.status).toBe(502);
    expect(body.error).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/openrouter|402/);
  });
  it("sends security headers on API answers", async () => {
    const r = await worker.fetch(req('{"message":"x"}', { "Content-Type": "text/plain" }), env());
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

describe("own per-IP limit (Cloudflare binding did not trigger live)", () => {
  it("answers 429 on the 11th request within a minute from one IP", async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) {
      const r = await worker.fetch(req("null", { "CF-Connecting-IP": "203.0.113.9" }), env());
      codes.push(r.status);
    }
    expect(codes.slice(0, 10).every((c) => c === 400)).toBe(true);
    expect(codes[10]).toBe(429);
  });
});
