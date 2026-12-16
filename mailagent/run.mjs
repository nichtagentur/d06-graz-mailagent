// Mail agent run: read d06-support@ (INBOX + Junk), answer route questions once, then exit.
// Usage: node mailagent/run.mjs [--dry-run]
// Answers carry Auto-Submitted: auto-replied; the server copies them into Sent (do not append again).
// Env: MAIL_SUPPORT_ADDRESS, MAIL_SUPPORT_PASS, OPENROUTER_API_KEY
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer/index.js";
import { skipReason } from "./filters.js";
import { answerMail } from "./answer.js";

const STOP_DATE = new Date("2026-12-18T23:59:59+01:00"); // mailbox and keys are revoked after this
const MAX_PER_RUN = 10;
const HOST = "mail.nichtagentur.at";
const FOLDERS = ["INBOX", "Junk"];

const dryRun = process.argv.includes("--dry-run");
const self = process.env.MAIL_SUPPORT_ADDRESS;
const pass = process.env.MAIL_SUPPORT_PASS;
const apiKey = process.env.OPENROUTER_API_KEY;

if (new Date() > STOP_DATE) {
  console.log("stop date passed, exiting");
  process.exit(0);
}
if (!self || !pass || !apiKey) throw new Error("missing MAIL_SUPPORT_ADDRESS, MAIL_SUPPORT_PASS or OPENROUTER_API_KEY");

const imap = new ImapFlow({ host: HOST, port: 993, secure: true, auth: { user: self, pass }, logger: false });
const smtp = nodemailer.createTransport({ host: HOST, port: 587, secure: false, requireTLS: true, auth: { user: self, pass } });

async function answeredToday(address) {
  const lock = await imap.getMailboxLock("Sent");
  try {
    const since = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Vienna" }));
    // Only our own agent answers count (they carry Auto-Submitted: auto-replied).
    return ((await imap.search({ to: address, since, header: { "auto-submitted": "auto-replied" } }, { uid: true })) || []).length;
  } finally {
    lock.release();
  }
}

async function handle(folder, uid) {
  const lock = await imap.getMailboxLock(folder);
  let parsed;
  try {
    const msg = await imap.fetchOne(String(uid), { source: true }, { uid: true });
    parsed = await simpleParser(msg.source);
    // Mark first: a crash after this never leads to a second answer.
    if (!dryRun) await imap.messageFlagsAdd(String(uid), ["\\Seen", "\\Answered"], { uid: true });
  } finally {
    lock.release();
  }
  const from = parsed.from?.value?.[0]?.address || "";
  const reason = skipReason({ from, headers: parsed.headers }, { self, answeredToday: from ? await answeredToday(from) : 0 });
  if (reason) return console.log(`skip ${folder}/${uid}: ${reason}`);

  const reply = await answerMail({ subject: parsed.subject, text: parsed.text || "" }, { apiKey });
  const subject = /^re:/i.test(parsed.subject || "") ? parsed.subject : `Re: ${parsed.subject || ""}`.trim();
  const mail = {
    from: `Öffi-Chat Graz <${self}>`, to: from, subject,
    inReplyTo: parsed.messageId, references: [parsed.references, parsed.messageId].flat().filter(Boolean),
    headers: { "Auto-Submitted": "auto-replied" }, // other bots must not answer us
    text: reply.text, html: reply.html, attachments: reply.attachments,
  };
  console.log(`${dryRun ? "would answer" : "answer"} ${folder}/${uid}: ${reply.kind} (${reply.lang})`);
  if (dryRun) return;
  const raw = await new MailComposer(mail).compile().build();
  await smtp.sendMail({ envelope: { from: self, to: [from] }, raw }); // the server files it in Sent itself
}

await imap.connect();
let done = 0;
try {
  for (const folder of FOLDERS) {
    let uids;
    const lock = await imap.getMailboxLock(folder);
    try {
      uids = (await imap.search({ seen: false, answered: false }, { uid: true })) || [];
    } finally {
      lock.release();
    }
    for (const uid of uids) {
      if (done >= MAX_PER_RUN) break;
      done++;
      try {
        await handle(folder, uid);
      } catch (e) {
        console.error(`error ${folder}/${uid}: ${e.message}`);
      }
    }
  }
} finally {
  await imap.logout();
}
console.log(`run done, ${done} mail(s) looked at`);
