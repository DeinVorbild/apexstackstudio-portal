import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { changePassword, isResetTokenValid, login, requestPasswordReset, resetPassword } from "@/server/auth";
import { auditRows } from "@/server/audit";
import { db } from "@/server/db";
import { createSession, findSession, hashToken } from "@/server/session";
import { setLanguage } from "@/server/users";
import { META, PASSWORD, registerUser } from "../helpers/users";

const OUTBOX = () => process.env.MAIL_OUTBOX_DIR ?? "";
const NEW_PASSWORD = "ganz-neues-passwort-2";

function mails(): Array<{ file: string; text: string }> {
  if (!fs.existsSync(OUTBOX())) return [];
  return fs
    .readdirSync(OUTBOX())
    .filter((f) => f.endsWith(".eml"))
    .sort()
    .map((f) => ({ file: f, text: fs.readFileSync(path.join(OUTBOX(), f), "utf8") }));
}

function tokenFrom(text: string): string {
  const match = /\/lozinka\/nova\?t=([A-Za-z0-9_-]{43})/.exec(text);
  if (!match?.[1]) throw new Error("kein Link in der Mail");
  return match[1];
}

async function requestFor(email: string, ip = "203.0.113.50"): Promise<string> {
  // die neue Mail an ihrem Dateinamen erkennen – nicht an der Reihenfolge (Tests stellen die Uhr um)
  const before = new Set(mails().map((m) => m.file));
  expect(await requestPasswordReset({ email }, { ...META, ip })).toEqual({ ok: true });
  const added = mails().filter((m) => !before.has(m.file));
  expect(added).toHaveLength(1);
  const mail = added[0];
  if (!mail) throw new Error("keine Mail");
  lastMail = mail.text;
  return tokenFrom(mail.text);
}

let lastMail = "";

describe("Passwort zurücksetzen", () => {
  it("schreibt eine Mail mit Link in den Postausgang – Absender ApexStackStudio, Unterschrift Leo", async () => {
    const { email } = await registerUser("test", { name: "Ana Test" });
    const token = await requestFor(email);
    expect(lastMail).toContain("From: ApexStackStudio <");
    expect(lastMail).toContain(`To: <${email}>`);
    expect(lastMail).toContain(`http://localhost:3020/lozinka/nova?t=${token}`);
    expect(lastMail).toContain("Zdravo Ana Test,");
    expect(lastMail).toMatch(/\r?\nLeo\r?\nApexStackStudio/);
    expect(lastMail).toContain("60 minuta");
    // in der Datenbank liegt nur der Hash des Tokens
    const rows = JSON.stringify(db().prepare("SELECT * FROM password_resets").all());
    expect(rows).toContain(hashToken(token));
    expect(rows).not.toContain(token);
    expect(isResetTokenValid(token)).toBe(true);
  });

  it("die Mail kommt in der Sprache des Kontos", async () => {
    const de = await registerUser("zweiter");
    await requestFor(de.email, "203.0.113.51");
    expect(lastMail).toContain("Guten Tag Ana Test,");
    const en = await registerUser("test");
    setLanguage(en.user.id, "en");
    await requestFor(en.email, "203.0.113.52");
    expect(lastMail).toContain("Hello Ana Test,");
  });

  it("unbekannte E-Mail: dieselbe Antwort, aber keine Mail", async () => {
    const before = mails().length;
    expect(await requestPasswordReset({ email: "niemand@test.example" }, { ...META, ip: "203.0.113.53" })).toEqual({ ok: true });
    expect(await requestPasswordReset({ email: "kein e-mail" }, { ...META, ip: "203.0.113.53" })).toEqual({ ok: true });
    expect(mails().length).toBe(before);
  });

  it("neues Passwort gilt, das alte nicht mehr, und alle Sitzungen sind beendet", async () => {
    const { email, user, token: sessionToken } = await registerUser();
    const other = createSession(user.id, "anderes Gerät");
    const token = await requestFor(email, "203.0.113.54");

    expect(await resetPassword({ token, password: NEW_PASSWORD }, META)).toEqual({ ok: true });
    expect(findSession(sessionToken)).toBeNull();
    expect(findSession(other.token)).toBeNull();
    expect(await login({ email, password: PASSWORD }, { ...META, ip: "203.0.113.55" })).toEqual({ ok: false, reason: "invalid" });
    expect((await login({ email, password: NEW_PASSWORD }, { ...META, ip: "203.0.113.55" })).ok).toBe(true);
    expect(JSON.stringify(auditRows())).not.toContain(NEW_PASSWORD);
  });

  it("einmalig: der Link lässt sich nicht zweimal benutzen", async () => {
    const { email } = await registerUser();
    const token = await requestFor(email, "203.0.113.56");
    expect(await resetPassword({ token, password: NEW_PASSWORD }, META)).toEqual({ ok: true });
    expect(isResetTokenValid(token)).toBe(false);
    expect(await resetPassword({ token, password: "noch-ein-passwort-3" }, META)).toEqual({ ok: false, reason: "token_invalid" });
    expect((await login({ email, password: NEW_PASSWORD }, { ...META, ip: "203.0.113.57" })).ok).toBe(true);
  });

  it("abgelaufen: nach 60 Minuten gilt der Link nicht mehr", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-11-12T12:00:00Z").getTime();
    vi.setSystemTime(start);
    const { email } = await registerUser();
    const token = await requestFor(email, "203.0.113.58");

    vi.setSystemTime(start + 59 * 60_000);
    expect(isResetTokenValid(token)).toBe(true);
    vi.setSystemTime(start + 60 * 60_000 + 1000);
    expect(isResetTokenValid(token)).toBe(false);
    expect(await resetPassword({ token, password: NEW_PASSWORD }, META)).toEqual({ ok: false, reason: "token_invalid" });
    expect((await login({ email, password: PASSWORD }, { ...META, ip: "203.0.113.59" })).ok).toBe(true);
  });

  it("ein neuer Link macht den alten ungültig", async () => {
    const { email } = await registerUser();
    const first = await requestFor(email, "203.0.113.60");
    const second = await requestFor(email, "203.0.113.60");
    expect(first).not.toBe(second);
    expect(isResetTokenValid(first)).toBe(false);
    expect(isResetTokenValid(second)).toBe(true);
  });

  it("falsches oder verformtes Token und zu kurzes Passwort werden abgelehnt", async () => {
    const { email } = await registerUser();
    const token = await requestFor(email, "203.0.113.61");
    expect(await resetPassword({ token: "B".repeat(43), password: NEW_PASSWORD }, META)).toEqual({ ok: false, reason: "token_invalid" });
    expect(await resetPassword({ token: "", password: NEW_PASSWORD }, META)).toEqual({ ok: false, reason: "token_invalid" });
    expect(await resetPassword({ token, password: "kurz" }, META)).toEqual({ ok: false, reason: "input" });
    expect(isResetTokenValid(token)).toBe(true); // nicht verbraucht
    expect(isResetTokenValid(null)).toBe(false);
  });

  it("höchstens 3 Mails pro Stunde je Konto – die Antwort bleibt gleich", async () => {
    const { email } = await registerUser();
    const before = mails().length;
    for (let i = 0; i < 5; i++) {
      expect(await requestPasswordReset({ email }, { ...META, ip: `203.0.113.${70 + i}` })).toEqual({ ok: true });
    }
    expect(mails().length).toBe(before + 3);
  });

  it("zu viele Anfragen von einer Adresse werden gebremst", async () => {
    const ip = "203.0.113.99";
    for (let i = 0; i < 10; i++) {
      expect(await requestPasswordReset({ email: `x${i}@test.example` }, { ...META, ip })).toEqual({ ok: true });
    }
    expect(await requestPasswordReset({ email: "x@test.example" }, { ...META, ip })).toEqual({ ok: false, reason: "rate_limited" });
  }, 30_000);

  it("Passwort ändern (angemeldet): altes Passwort nötig, andere Sitzungen enden", async () => {
    const { email, user, token } = await registerUser();
    const other = createSession(user.id, null);
    expect(await changePassword({ userId: user.id, current: "falsch-falsch-falsch", next: NEW_PASSWORD })).toEqual({ ok: false, reason: "wrong_current" });
    expect(await changePassword({ userId: user.id, current: PASSWORD, next: "kurz" })).toEqual({ ok: false, reason: "input" });
    expect(await changePassword({ userId: user.id, current: PASSWORD, next: PASSWORD })).toEqual({ ok: false, reason: "same" });
    expect(await changePassword({ userId: user.id, current: PASSWORD, next: NEW_PASSWORD, keepTokenHash: hashToken(token) })).toEqual({ ok: true });
    expect(findSession(token)).not.toBeNull();
    expect(findSession(other.token)).toBeNull();
    expect((await login({ email, password: NEW_PASSWORD }, { ...META, ip: "203.0.113.120" })).ok).toBe(true);
  });
});
