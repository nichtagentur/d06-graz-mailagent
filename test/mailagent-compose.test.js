import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseItineraries } from "../src/transit.js";
import { buildReply, validateTexts, DEFAULT_TEXTS, writeTexts } from "../mailagent/compose.js";

const plan = JSON.parse(readFileSync(new URL("./fixtures/plan-graz.json", import.meta.url)));
const trips = parseItineraries(plan, { fromName: "Jakominiplatz", toName: "Hauptbahnhof" });

describe("buildReply", () => {
  const r = buildReply({ kind: "route", texts: DEFAULT_TEXTS.de, trips, from: { name: "Graz Jakominiplatz" },
    to: { name: "Graz Hauptbahnhof" }, mapCid: "karte@d06" });
  it("contains a table row per trip with line and times", () => {
    expect((r.html.match(/<tr>/g) || []).length).toBe(trips.length + 1);
    expect(r.html).toContain(">1<");
    expect(r.html).toMatch(/14:35/);
  });
  it("embeds the map by cid and links the live chat", () => {
    expect(r.html).toContain('src="cid:karte@d06"');
    expect(r.html).toContain("https://d06-graz-oeffi-chat.nichtagentur.workers.dev");
  });
  it("has a plain text part with the departures", () => {
    expect(r.text).toMatch(/14:35/);
    expect(r.text).toContain("Hauptbahnhof");
  });
  it("escapes HTML from texts and place names", () => {
    const x = buildReply({ kind: "route", texts: { ...DEFAULT_TEXTS.de, intro: "<img src=x onerror=alert(1)>" }, trips,
      from: { name: "<b>A</b>" }, to: { name: "B" }, mapCid: "c" });
    expect(x.html).not.toContain("<img src=x");
    expect(x.html).not.toContain("<b>A</b>");
  });
  it("asks back naming the place it could not find", () => {
    const q = buildReply({ kind: "ask", texts: DEFAULT_TEXTS.en, missing: "Stephansdom <Wien>" });
    expect(q.text).toContain('"Stephansdom <Wien>"');
    expect(q.html).toContain("Stephansdom &lt;Wien&gt;");
    expect(q.html).not.toContain("cid:");
  });
});

describe("validateTexts", () => {
  it("falls back to defaults for missing or oversized labels", () => {
    const t = validateTexts({ intro: "Hallo", labels: { departure: "x".repeat(500) } }, "de");
    expect(t.intro).toBe("Hallo");
    expect(t.labels.departure).toBe(DEFAULT_TEXTS.de.labels.departure);
    expect(t.labels.line).toBe(DEFAULT_TEXTS.de.labels.line);
  });
  it("uses English defaults for unknown languages", () => {
    expect(validateTexts(null, "fr").labels.line).toBe(DEFAULT_TEXTS.en.labels.line);
  });
});

describe("writeTexts", () => {
  it("never sends the original mail to the second model call", async () => {
    let body;
    const f = async (url, init) => { body = JSON.parse(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"intro":"Bonjour","labels":{"line":"Ligne"}}' } }] })); };
    const t = await writeTexts({ lang: "fr", kind: "route", summary: "Linie 1 ab 14:35" }, { apiKey: "k", fetchFn: f });
    expect(t.intro).toBe("Bonjour");
    expect(t.labels.line).toBe("Ligne");
    expect(JSON.stringify(body)).not.toContain("<mail>");
  });
});
