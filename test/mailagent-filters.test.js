import { describe, it, expect } from "vitest";
import { skipReason } from "../mailagent/filters.js";

const SELF = "support@example.org";
const mail = (from, headers = {}) => ({ from, headers: new Map(Object.entries(headers)) });

describe("skipReason", () => {
  it("lets a normal guest mail through", () => {
    expect(skipReason(mail("gast@example.com"), { self: SELF, answeredToday: 0 })).toBeNull();
  });
  it.each([
    [{ "auto-submitted": "auto-replied" }, "auto"],
    [{ "x-autoreply": "yes" }, "auto"],
    [{ "x-autorespond": "1" }, "auto"],
    [{ precedence: "bulk" }, "auto"],
    [{ precedence: "list" }, "auto"],
    [{ "list-id": "<news.example.com>" }, "list"],
  ])("skips auto-replies and lists %o", (h, reason) => {
    expect(skipReason(mail("gast@example.com", h), { self: SELF, answeredToday: 0 })).toBe(reason);
  });
  it("answers when Auto-Submitted is 'no'", () => {
    expect(skipReason(mail("gast@example.com", { "auto-submitted": "no" }), { self: SELF, answeredToday: 0 })).toBeNull();
  });
  it.each(["noreply@x.at", "no-reply@x.at", "MAILER-DAEMON@x.at", "postmaster@x.at"])("skips system sender %s", (a) => {
    expect(skipReason(mail(a), { self: SELF, answeredToday: 0 })).toBe("system");
  });
  it("never answers itself (loop)", () => {
    expect(skipReason(mail("Support@Example.org"), { self: SELF, answeredToday: 0 })).toBe("self");
  });
  it("stops after 10 answers to the same sender per day (raised from 3 on request)", () => {
    expect(skipReason(mail("gast@example.com"), { self: SELF, answeredToday: 9 })).toBeNull();
    expect(skipReason(mail("gast@example.com"), { self: SELF, answeredToday: 10 })).toBe("limit");
  });
  it("skips mails without a sender", () => {
    expect(skipReason(mail(""), { self: SELF, answeredToday: 0 })).toBe("system");
  });
});
