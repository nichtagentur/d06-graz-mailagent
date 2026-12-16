// Route as PNG for the mail (mails run no JavaScript, so no interactive map).
import StaticMaps from "staticmaps";

const PALETTE = ["#c8102e", "#0066b3", "#00843d", "#e87722", "#7a1f86", "#008c95", "#b5651d", "#d4007a"];
const lineColor = (l) =>
  /^#[0-9a-f]{6}$/i.test(l.color || "") ? l.color : PALETTE[[...String(l.line)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];

export async function renderMap(trip, { width = 600, height = 400 } = {}) {
  const map = new StaticMaps({
    width, height, paddingX: 40, paddingY: 40,
    tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    tileRequestHeader: { "User-Agent": "d06-graz-mailagent/0.1 (+https://d06-graz-oeffi-chat.nichtagentur.workers.dev)" },
    tileRequestLimit: 2,
  });
  for (const l of trip.legs) {
    const coords = l.path.map(([lat, lon]) => [lon, lat]); // staticmaps wants [lon, lat]
    if (l.mode === "WALK") map.addLine({ coords, color: "#1d1d1bCC", width: 4 });
    else { map.addLine({ coords, color: "#FFFFFF", width: 10 }); map.addLine({ coords, color: lineColor(l), width: 6 }); }
  }
  const [sLat, sLon] = trip.legs[0].path[0];
  const [eLat, eLon] = trip.legs.at(-1).path.at(-1);
  map.addCircle({ coord: [sLon, sLat], radius: 30, fill: "#1d1d1b", color: "#FFFFFF", width: 3 });
  map.addCircle({ coord: [eLon, eLat], radius: 30, fill: "#c8102e", color: "#FFFFFF", width: 3 });
  await map.render();
  return map.image.buffer("image/png");
}
