// One-off mail with fresh Graz departures (fetched at send time).
// Usage: node scripts/mail-departures.mjs "<from>" "<to>" [--dry-run]
// Needs MAIL_ADDRESS, SMTP_USER, SMTP_PASS from ~/.env. Sends to the desktop's own mailbox only.
import nodemailer from "nodemailer";
import { findPlace, planTrip } from "../src/transit.js";

const STOP_DATE = new Date("2026-12-18T23:59:59+01:00");
const [fromQ, toQ] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const dryRun = process.argv.includes("--dry-run");
if (new Date() > STOP_DATE) { console.log("stop date passed, not sending"); process.exit(0); }

const hm = (iso) => new Date(iso).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const [from] = await findPlace(fromQ);
const [to] = await findPlace(toQ);
if (!from || !to) throw new Error("place not found");
const trips = await planTrip(from, to);

const rows = trips.map((t) => {
  const ride = t.legs.find((l) => l.mode !== "WALK");
  const delay = !ride ? "" : !ride.realTime ? "Fahrplan" : ride.delayMin > 0 ? `+${ride.delayMin} min (Plan ${hm(ride.scheduledDeparture)})` : "pünktlich";
  return { dep: hm(ride ? ride.departure : t.departure), lines: t.lines.join(" + ") || "zu Fuß", headsign: ride?.headsign || "", stop: ride?.from || "", arr: hm(t.arrival), dur: t.durationMin, delay };
});
const now = hm(new Date().toISOString());
const subject = `Abfahrten ${from.name.replace(/^Graz /, "")} -> ${to.name} (Stand ${now})`;
const text = [`${subject}\n`, ...rows.map((r) => `${r.dep}  Linie ${r.lines} Ri. ${r.headsign}  ab ${r.stop}  an ${r.arr} (${r.dur} min)  ${r.delay}`),
  "\nLive mit Karte: https://d06-graz-oeffi-chat.nichtagentur.workers.dev"].join("\n");
const td = 'style="padding:6px 10px;border-bottom:1px solid #ddd"';
const html = `<div style="font-family:system-ui,sans-serif"><h2 style="margin:0 0 4px">${esc(from.name)} &rarr; ${esc(to.name)}</h2>
<p style="color:#666;margin:0 0 12px">Echtzeit-Stand ${now} Uhr, Daten: Transitous</p>
<table style="border-collapse:collapse"><tr>${["Abfahrt", "Linie", "Richtung", "ab", "Ankunft", "Dauer", "Status"].map((h) => `<th ${td} align="left">${h}</th>`).join("")}</tr>
${rows.map((r) => `<tr><td ${td}><b>${r.dep}</b></td><td ${td}>${esc(r.lines)}</td><td ${td}>${esc(r.headsign)}</td><td ${td}>${esc(r.stop)}</td><td ${td}>${r.arr}</td><td ${td}>${r.dur} min</td><td ${td}>${esc(r.delay)}</td></tr>`).join("\n")}
</table><p><a href="https://d06-graz-oeffi-chat.nichtagentur.workers.dev">Live mit Karte im Öffi-Chat Graz</a></p></div>`;

if (dryRun) { console.log(subject); console.log(text); process.exit(0); }
const to_addr = process.env.MAIL_ADDRESS;
const tx = nodemailer.createTransport({ host: "mail.nichtagentur.at", port: 587, secure: false, requireTLS: true,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
const info = await tx.sendMail({ from: `Öffi-Chat Graz <${to_addr}>`, to: to_addr, subject, text, html });
console.log("sent", info.messageId, subject);
