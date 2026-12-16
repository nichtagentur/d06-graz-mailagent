// Transitous / MOTIS helpers for Graz: geocode filter, itinerary parser, polyline decoder.

export const API = "https://api.transitous.org/api";
// Transitous asks every client to identify itself.
export const HEADERS = { "User-Agent": "d06-graz-oeffi-chat/0.1 (+https://d06-graz-oeffi-chat.nichtagentur.workers.dev)" };
export const GRAZ_BOX = { minLat: 46.95, maxLat: 47.15, minLon: 15.3, maxLon: 15.6 };

export function inGraz(lat, lon) {
  return lat >= GRAZ_BOX.minLat && lat <= GRAZ_BOX.maxLat && lon >= GRAZ_BOX.minLon && lon <= GRAZ_BOX.maxLon;
}

// Encoded polyline (Google algorithm), MOTIS uses precision 6.
export function decodePolyline(str, precision = 6) {
  const factor = 10 ** precision;
  const out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d; else lon += d;
    }
    out.push([lat / factor, lon / factor].map((v) => Math.round(v * 1e6) / 1e6));
  }
  return out;
}

// Upstream names are data: strip control characters, cap the length (also limits indirect prompt injection).
const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
const stripGraz = (name) => clean(name).replace(/^Graz\s+/, "");
const hexColor = (c) => (/^[0-9a-f]{6}$/i.test(c || "") ? `#${c}` : null);
const minutes = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 60000);

function placeName(p, fallback) {
  if (p.name === "START" || p.name === "END") return fallback || (p.name === "START" ? "Start" : "Ziel");
  return stripGraz(p.name);
}

export function parseItineraries(plan, { fromName, toName } = {}) {
  return (plan.itineraries || []).map((it) => {
    const legs = it.legs.map((l) => {
      const g = l.legGeometry;
      const path = g ? decodePolyline(g.points, Number(g.precision) || 6) : [];
      return {
        mode: l.mode,
        line: clean(l.routeShortName || l.displayName).slice(0, 8) || null,
        headsign: l.headsign ? stripGraz(l.headsign) : null,
        agency: clean(l.agencyName) || null,
        color: hexColor(l.routeColor),
        from: placeName(l.from, fromName),
        to: placeName(l.to, toName),
        departure: l.startTime,
        scheduledDeparture: l.scheduledStartTime || l.startTime,
        arrival: l.endTime,
        scheduledArrival: l.scheduledEndTime || l.endTime,
        delayMin: minutes(l.startTime, l.scheduledStartTime || l.startTime),
        realTime: !!l.realTime,
        cancelled: !!l.cancelled,
        track: clean(l.from.track || l.from.scheduledTrack).slice(0, 8) || null,
        durationMin: Math.round((l.duration || 0) / 60),
        path: path.length >= 2 ? path : [[l.from.lat, l.from.lon], [l.to.lat, l.to.lon]],
      };
    });
    return {
      departure: it.startTime,
      arrival: it.endTime,
      durationMin: Math.round(it.duration / 60),
      transfers: it.transfers,
      lines: legs.filter((l) => l.mode !== "WALK").map((l) => l.line),
      legs,
    };
  });
}

export function pickGrazPlaces(results) {
  return (results || [])
    .filter((r) => inGraz(r.lat, r.lon))
    .map((r) => ({ name: clean(r.name), type: r.type, lat: r.lat, lon: r.lon }))
    .slice(0, 5);
}

export async function findPlace(name, fetchFn = fetch) {
  const q = /graz/i.test(name) ? name : `${name} Graz`;
  const r = await fetchFn(`${API}/v1/geocode?text=${encodeURIComponent(q)}&language=de`, { headers: HEADERS });
  if (!r.ok) throw new Error(`geocode ${r.status}`);
  return pickGrazPlaces(await r.json());
}

export async function planTrip(from, to, { time, arriveBy } = {}, fetchFn = fetch) {
  const p = new URLSearchParams({
    fromPlace: `${from.lat},${from.lon}`,
    toPlace: `${to.lat},${to.lon}`,
    numItineraries: "4",
    language: "de",
  });
  if (time) p.set("time", new Date(time).toISOString());
  if (arriveBy) p.set("arriveBy", "true");
  const r = await fetchFn(`${API}/v5/plan?${p}`, { headers: HEADERS });
  if (!r.ok) throw new Error(`plan ${r.status}`);
  return parseItineraries(await r.json(), { fromName: from.name, toName: to.name }).slice(0, 4);
}
