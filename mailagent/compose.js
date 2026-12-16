// Step 2: texts in the guest's language (model sees only facts, never the mail) + the reply mail itself.
import { askJson, clean } from "./llm.js";

export const LIVE_URL = "https://d06-graz-oeffi-chat.nichtagentur.workers.dev";

export const DEFAULT_TEXTS = {
  de: {
    intro: "Hier sind die nächsten Verbindungen:",
    ask: "Diesen Ort finde ich in Graz leider nicht. Bitte schick mir eine genauere Adresse oder Haltestelle in Graz:",
    info: "Ich bin der Öffi-Assistent für Graz. Schreib mir Start und Ziel in Graz, z. B. \"Vom Jakominiplatz zum Kunsthaus\", und ich schicke dir die nächsten Verbindungen mit Karte.",
    closing: "Gute Fahrt! Dein Öffi-Chat Graz",
    labels: { departure: "Abfahrt", line: "Linie", direction: "Richtung", from: "ab", arrival: "Ankunft", duration: "Dauer",
      status: "Status", ontime: "pünktlich", schedule: "Fahrplan", map: "Live-Karte im Öffi-Chat Graz", walk: "zu Fuß" },
  },
  en: {
    intro: "Here are the next connections:",
    ask: "I cannot find this place in Graz. Please send me a more precise address or stop in Graz:",
    info: "I am the public transport assistant for Graz. Send me a start and a destination in Graz, e.g. \"From Jakominiplatz to Kunsthaus\", and I will send you the next connections with a map.",
    closing: "Have a good trip! Your Öffi-Chat Graz",
    labels: { departure: "Departure", line: "Line", direction: "Direction", from: "from", arrival: "Arrival", duration: "Duration",
      status: "Status", ontime: "on time", schedule: "timetable", map: "Live map in Öffi-Chat Graz", walk: "walk" },
  },
};

export function validateTexts(x, lang) {
  const base = DEFAULT_TEXTS[lang] || DEFAULT_TEXTS.en;
  const pick = (v, d, max) => { const c = clean(v, max); return c && String(v).length <= max ? c : d; };
  const labels = {};
  for (const [k, d] of Object.entries(base.labels)) labels[k] = pick(x?.labels?.[k], d, 60);
  return {
    intro: pick(x?.intro, base.intro, 300), ask: pick(x?.ask, base.ask, 300),
    info: pick(x?.info, base.info, 400), closing: pick(x?.closing, base.closing, 120), labels,
  };
}

export async function writeTexts({ lang, kind, summary }, { apiKey, fetchFn = fetch }) {
  if (DEFAULT_TEXTS[lang] && kind !== "route") return validateTexts(null, lang);
  const system = [
    `Schreibe Texte für eine Antwort-Mail eines Öffi-Auskunftsdienstes für Graz in der Sprache "${lang}" (ISO-639-1).`,
    "Gib NUR JSON zurück mit: intro (1-2 Sätze, nennt die beste Verbindung aus den Fakten), ask, info, closing,",
    "labels {departure, line, direction, from, arrival, duration, status, ontime, schedule, map, walk}.",
    "Vorlage (Deutsch) zum Übersetzen: " + JSON.stringify(DEFAULT_TEXTS.de),
    "Erfinde keine Zeiten oder Linien; nutze nur die Fakten.",
  ].join("\n");
  try {
    const x = await askJson([{ role: "system", content: system }, { role: "user", content: `Fakten:\n${summary || "-"}` }],
      { apiKey, fetchFn, maxTokens: 2500 });
    return validateTexts(x, lang);
  } catch {
    return validateTexts(null, lang);
  }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const hm = (iso) => new Date(iso).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });
const short = (n) => String(n || "").replace(/^Graz\s+/, "");

export function tripRows(trips, L) {
  return trips.map((t) => {
    const ride = t.legs.find((l) => l.mode !== "WALK");
    const status = !ride ? L.walk : !ride.realTime ? L.schedule : ride.delayMin > 0 ? `+${ride.delayMin} min` : L.ontime;
    return { dep: hm(ride ? ride.departure : t.departure), lines: t.lines.join(" + ") || L.walk, direction: ride?.headsign || "",
      stop: short(ride?.from), arr: hm(t.arrival), dur: `${t.durationMin} min`, status };
  });
}

export function summarize(trips, from, to) {
  return `${short(from?.name)} -> ${short(to?.name)}\n` + tripRows(trips, DEFAULT_TEXTS.de.labels)
    .map((r) => `${r.dep} Linie ${r.lines} Ri. ${r.direction} ab ${r.stop}, an ${r.arr} (${r.dur}, ${r.status})`).join("\n");
}

const wrap = (inner) => `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1d1d1b;max-width:640px">${inner}</div>`;

export function buildReply({ kind, texts, trips = [], from, to, mapCid, missing = "" }) {
  const L = texts.labels;
  if (kind === "ask") {
    return {
      text: `${texts.ask}\n"${missing}"\n\n${texts.info}\n\n${texts.closing}`,
      html: wrap(`<p>${esc(texts.ask)}<br><b>"${esc(missing)}"</b></p><p>${esc(texts.info)}</p><p>${esc(texts.closing)}</p>`),
    };
  }
  if (kind !== "route") {
    return { text: `${texts.info}\n\n${LIVE_URL}\n\n${texts.closing}`,
      html: wrap(`<p>${esc(texts.info)}</p><p><a href="${LIVE_URL}">${esc(L.map)}</a></p><p>${esc(texts.closing)}</p>`) };
  }
  const rows = tripRows(trips, L);
  const td = 'style="padding:6px 8px;border-bottom:1px solid #e3ded3;text-align:left"';
  const head = [L.departure, L.line, L.direction, L.from, L.arrival, L.duration, L.status].map((h) => `<th ${td}>${esc(h)}</th>`).join("");
  const body = rows.map((r) => `<tr><td ${td}><b>${esc(r.dep)}</b></td><td ${td}>${esc(r.lines)}</td><td ${td}>${esc(r.direction)}</td><td ${td}>${esc(r.stop)}</td><td ${td}>${esc(r.arr)}</td><td ${td}>${esc(r.dur)}</td><td ${td}>${esc(r.status)}</td></tr>`).join("\n");
  const title = `${esc(short(from?.name))} &rarr; ${esc(short(to?.name))}`;
  return {
    text: [`${texts.intro}`, `${short(from?.name)} -> ${short(to?.name)}`, "",
      ...rows.map((r) => `${r.dep}  ${L.line} ${r.lines}  ${r.direction}  ${L.from} ${r.stop}  ${L.arrival} ${r.arr} (${r.dur})  ${r.status}`),
      "", `${L.map}: ${LIVE_URL}`, "", texts.closing].join("\n"),
    html: wrap(`<p>${esc(texts.intro)}</p><h3 style="margin:12px 0 6px">${title}</h3>
<table style="border-collapse:collapse;font-size:14px"><tr>${head}</tr>
${body}</table>
<p><img src="cid:${esc(mapCid)}" alt="${esc(L.map)}" width="600" style="max-width:100%;border-radius:8px;margin-top:12px"></p>
<p><a href="${LIVE_URL}">${esc(L.map)}</a></p><p>${esc(texts.closing)}</p>`),
  };
}
