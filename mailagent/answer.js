// One mail in, one reply out: route, question back, or info.
import { findPlace, planTrip } from "../src/transit.js";
import { extractRequest } from "./extract.js";
import { writeTexts, buildReply, summarize } from "./compose.js";
import { renderMap as defaultRenderMap } from "./map.js";

export async function answerMail(mail, { apiKey, fetchFn = fetch, now = new Date(), renderMap = defaultRenderMap }) {
  const req = await extractRequest(mail, { apiKey, now, fetchFn });
  const base = { lang: req.lang, attachments: [] };

  if (!req.isRoute) {
    const texts = await writeTexts({ lang: req.lang, kind: "info" }, { apiKey, fetchFn });
    return { ...base, kind: "info", ...buildReply({ kind: "info", texts }) };
  }

  const [fromHits, toHits] = [await findPlace(req.from, fetchFn), await findPlace(req.to, fetchFn)];
  if (!fromHits.length || !toHits.length) {
    const missing = !fromHits.length ? req.from : req.to;
    const texts = await writeTexts({ lang: req.lang, kind: "ask" }, { apiKey, fetchFn });
    return { ...base, kind: "ask", missing, ...buildReply({ kind: "ask", texts, missing }) };
  }

  const from = fromHits[0], to = toHits[0];
  const trips = await planTrip(from, to, { time: req.time, arriveBy: req.arriveBy }, fetchFn);
  if (!trips.length) {
    const texts = await writeTexts({ lang: req.lang, kind: "info" }, { apiKey, fetchFn });
    return { ...base, kind: "info", ...buildReply({ kind: "info", texts }) };
  }
  const texts = await writeTexts({ lang: req.lang, kind: "route", summary: summarize(trips, from, to) }, { apiKey, fetchFn });
  const mapCid = `karte-${now.getTime()}@d06-graz-mailagent`;
  const png = await renderMap(trips[0]);
  return {
    ...base, kind: "route", mapCid,
    attachments: [{ filename: "route.png", content: png, contentType: "image/png", cid: mapCid }],
    ...buildReply({ kind: "route", texts, trips, from, to, mapCid }),
  };
}
