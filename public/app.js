const map = L.map("map").setView([47.0707, 15.4395], 13);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: "&copy; OpenStreetMap, Daten: Transitous",
}).addTo(map);
const routeLayer = L.layerGroup().addTo(map);

const history = [];
let trips = [], active = 0, ends = null;
const $ = (id) => document.getElementById(id);
const PALETTE = ["#c8102e", "#0066b3", "#00843d", "#e87722", "#7a1f86", "#008c95", "#b5651d", "#d4007a"];
const color = (line) => [...String(line)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length;
const lineColor = (l) => (/^#[0-9a-f]{6}$/i.test(l.color || "") ? l.color : PALETTE[color(l.line)]);
const hm = (iso) => new Date(iso).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const firstRide = (t) => t.legs.find((l) => l.mode !== "WALK");

function say(text, cls) {
  const d = document.createElement("div");
  d.className = "msg " + cls;
  d.textContent = text;
  $("log").append(d);
  $("log").scrollTop = $("log").scrollHeight;
  return d;
}

async function ask(text) {
  if (!text.trim()) return;
  say(text, "me");
  history.push({ role: "user", content: text });
  const wait = say("Suche Verbindungen ...", "bot wait");
  $("send").disabled = true;
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history }) });
    const data = await r.json();
    wait.remove();
    say(data.reply, "bot");
    history.push({ role: "assistant", content: data.reply });
    if (data.trips?.length) { trips = data.trips; ends = { from: data.from, to: data.to }; render(0); }
  } catch (e) {
    wait.remove();
    say("Keine Verbindung zum Server. Bitte nochmal.", "bot");
  } finally {
    $("send").disabled = false;
  }
}

function delayHtml(l) {
  if (!l) return "";
  if (!l.realTime) return `<span class="walk">Fahrplan</span>`;
  if (l.delayMin > 0) return `<span class="late">+${l.delayMin} min</span><span class="sched">${hm(l.scheduledDeparture)}</span>`;
  return `<span class="ontime">pünktlich</span>`;
}

function render(i) {
  active = i;
  $("results").hidden = false;
  $("rows").innerHTML = trips.map((t, k) => {
    const ride = firstRide(t);
    const badges = t.legs.filter((l) => l.mode !== "WALK")
      .map((l) => `<span class="badge" style="background:${lineColor(l)}">${esc(l.line)}</span>`).join("") || `<span class="walk">zu Fuß</span>`;
    return `<tr data-i="${k}" class="${k === i ? "active" : ""}">
      <td class="cd" data-t="${esc(ride ? ride.departure : t.departure)}"></td>
      <td>${hm(ride ? ride.departure : t.departure)}<br>${delayHtml(ride)}</td>
      <td>${badges}</td>
      <td>${hm(t.arrival)}</td>
      <td class="hide-sm">${Number(t.durationMin)} min</td></tr>`;
  }).join("");
  const t = trips[i];
  $("legs").innerHTML = t.legs.map((l) => l.mode === "WALK"
    ? `${hm(l.departure)} zu Fuß ${l.durationMin} min: ${esc(l.from)} &rarr; ${esc(l.to)}`
    : `${hm(l.departure)} <b><span class="badge" style="background:${lineColor(l)}">${esc(l.line)}</span> Ri. ${esc(l.headsign)}</b> ab ${esc(l.from)}${l.track ? " (Steig " + esc(l.track) + ")" : ""} &rarr; ${esc(l.to)} an ${hm(l.arrival)}`
  ).join("<br>");
  drawMap(t);
  tick();
}

function drawMap(t) {
  routeLayer.clearLayers();
  const all = [];
  for (const l of t.legs) {
    all.push(...l.path);
    L.polyline(l.path, l.mode === "WALK"
      ? { color: "#555", weight: 4, dashArray: "4 8", opacity: .8 }
      : { color: lineColor(l), weight: 6, opacity: .9 })
      .bindTooltip(l.mode === "WALK" ? "zu Fuß" : `Linie ${esc(l.line)} Ri. ${esc(l.headsign)}`).addTo(routeLayer);
    if (l.mode !== "WALK") {
      L.circleMarker(l.path[0], { radius: 6, color: "#fff", weight: 2, fillColor: lineColor(l), fillOpacity: 1 })
        .bindTooltip(`${esc(l.from)} ab ${hm(l.departure)}`).addTo(routeLayer);
    }
  }
  const s = t.legs[0].path[0], e = t.legs.at(-1).path.at(-1);
  L.marker(s).bindTooltip("Start: " + esc(ends?.from?.name || t.legs[0].from)).addTo(routeLayer);
  L.marker(e).bindTooltip("Ziel: " + esc(ends?.to?.name || t.legs.at(-1).to)).addTo(routeLayer);
  map.fitBounds(L.latLngBounds(all), { padding: [24, 24] });
}

function tick() {
  for (const td of document.querySelectorAll("td.cd")) {
    const s = Math.round((Date.parse(td.dataset.t) - Date.now()) / 1000);
    td.textContent = s <= 0 ? "jetzt" : s >= 3600 ? Math.floor(s / 60) + " min" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
}
setInterval(tick, 1000);

$("rows").addEventListener("click", (e) => { const tr = e.target.closest("tr"); if (tr) render(+tr.dataset.i); });
$("f").addEventListener("submit", (e) => { e.preventDefault(); const v = $("q").value; $("q").value = ""; ask(v); });
document.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => ask(b.textContent)));
