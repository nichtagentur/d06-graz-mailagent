// Which mails the agent must NOT answer (loops, auto-replies, lists, limits).
const SYSTEM_SENDER = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce[s]?)([+.-].*)?@/i;
export const MAX_PER_SENDER_PER_DAY = 10;

export function skipReason(mail, { self, answeredToday }) {
  const h = (name) => String(mail.headers?.get(name) ?? "").toLowerCase();
  const from = String(mail.from || "").toLowerCase().trim();
  if (!from || SYSTEM_SENDER.test(from)) return "system";
  if (from === String(self).toLowerCase()) return "self";
  const auto = h("auto-submitted");
  if ((auto && auto !== "no") || h("x-autoreply") || h("x-autorespond") || /^(bulk|list|junk|auto_reply)$/.test(h("precedence"))) {
    return "auto";
  }
  if (h("list-id") || h("list-unsubscribe")) return "list";
  if (answeredToday >= MAX_PER_SENDER_PER_DAY) return "limit";
  return null;
}
