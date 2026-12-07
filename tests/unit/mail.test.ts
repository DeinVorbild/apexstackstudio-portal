import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { requestPasswordReset } from "@/server/auth";
import { auditRows } from "@/server/audit";
import { panelData } from "@/server/cc/client";
import { setMockUserStatus } from "@/server/cc/mock/adapter";
import { mail as mailConfig } from "@/server/env";
import { mailDriver } from "@/server/mail";
import { buildPasswordResetMail, writeToOutbox } from "@/server/mail-file";
import { findUserById } from "@/server/users";
import { META, registerUser } from "../helpers/users";

const LINK = "http://localhost:3020/lozinka/nova?t=" + "A".repeat(43);
const outbox = () => process.env.MAIL_OUTBOX_DIR ?? "";
const emls = () => (fs.existsSync(outbox()) ? fs.readdirSync(outbox()).filter((f) => f.endsWith(".eml")).sort() : []);
const read = (file: string) => fs.readFileSync(path.join(outbox(), file), "utf8");

describe("Passwort-Mail", () => {
  it("Text in me, en und de: Anrede, Link, Gültigkeit, Unterschrift „Leo“, Absender ApexStackStudio", () => {
    const expected = {
      me: ["Zdravo Ana,", "60 minuta", "Pozdrav,"],
      en: ["Hello Ana,", "60 minutes", "Best regards,"],
      de: ["Guten Tag Ana,", "60 Minuten", "Viele Grüße"],
    } as const;
    for (const lang of ["me", "en", "de"] as const) {
      const mail = buildPasswordResetMail({ lang, name: "Ana", link: LINK, minutes: 60 });
      for (const part of expected[lang]) expect(mail.text).toContain(part);
      expect(mail.text).toContain(LINK);
      expect(mail.text.trimEnd().split("\n").slice(-2)).toEqual(["Leo", "ApexStackStudio"]);
      expect(mail.html).toContain(`href="${LINK}"`);
      expect(mail.html).toContain("Leo<br>ApexStackStudio");
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(mail.text).not.toMatch(/\{\w+\}/); // kein offener Platzhalter
    }
  });

  it("Namen werden im HTML entschärft", () => {
    const mail = buildPasswordResetMail({ lang: "en", name: '<img src=x onerror="alert(1)">', link: LINK, minutes: 60 });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img");
  });

  it("Treiber file: schreibt .eml und .html in den Postausgang, Kopfzeilen ohne Einschleusen", async () => {
    const before = emls().length;
    const built = buildPasswordResetMail({ lang: "me", name: "Ana", link: LINK, minutes: 60 });
    const file = await writeToOutbox({ to: "ana@test.example\r\nBcc: boese@evil.example", ...built });
    expect(emls().length).toBe(before + 1);
    const eml = fs.readFileSync(file, "utf8");
    expect(eml).toMatch(/^From: ApexStackStudio <[^>]+>\r\n/);
    expect(eml).not.toMatch(/\r\nBcc:/);
    expect(eml).toContain("Subject: Nova lozinka za Zonu za klijente");
    expect(eml).toContain(LINK);
    expect(fs.existsSync(file.replace(/\.eml$/, ".html"))).toBe(true);
  });

  it("Vorgabe: im Beispielmodus „file“, sonst verschickt das Control Center", () => {
    const saved = { driver: process.env.MAIL_DRIVER, mock: process.env.APEX_CC_MOCK };
    try {
      delete process.env.MAIL_DRIVER;
      process.env.APEX_CC_MOCK = "1";
      expect(mailDriver()).toBe("file");
      process.env.APEX_CC_MOCK = "0";
      expect(mailDriver()).toBe("controlCenter");
      process.env.MAIL_DRIVER = "file";
      expect(mailDriver()).toBe("file");
      process.env.MAIL_DRIVER = "control-center";
      expect(mailConfig().driver).toBe("controlCenter");
    } finally {
      process.env.MAIL_DRIVER = saved.driver;
      process.env.APEX_CC_MOCK = saved.mock;
    }
  });
});

describe("Passwort-Mail über das Control Center (Treiber controlCenter, hier gegen den Mock)", () => {
  async function withDriver<T>(run: () => Promise<T>): Promise<T> {
    const saved = process.env.MAIL_DRIVER;
    process.env.MAIL_DRIVER = "controlCenter";
    try {
      return await run();
    } finally {
      process.env.MAIL_DRIVER = saved;
    }
  }

  it("das Control Center bekommt Benutzer und Link und verschickt in der Sprache des Benutzers", async () => {
    const { email } = await registerUser("zweiter", { name: "Marko Zweiter" });
    const before = new Set(emls());
    await withDriver(async () => {
      expect(await requestPasswordReset({ email }, { ...META, ip: "192.0.2.10" })).toEqual({ ok: true });
      await vi.waitFor(() => expect(emls().filter((f) => !before.has(f))).toHaveLength(1), { timeout: 3000 });
    });
    const eml = read(emls().find((f) => !before.has(f)) ?? "");
    expect(eml).toContain(`To: <${email}>`);
    expect(eml).toContain("Guten Tag Marko Zweiter,");
    expect(eml).toMatch(/http:\/\/localhost:3020\/lozinka\/nova\?t=[A-Za-z0-9_-]{43}/);
  });

  it("Regeln des Control Centers: Link muss ins Panel zeigen, nur aktive Benutzer, 3 je Stunde", async () => {
    const { user } = await registerUser("test");
    const ccUserId = findUserById(user.id)?.cc_user_id ?? "";
    const data = panelData();
    await expect(data.sendPasswordResetMail(ccUserId, "https://evil.example/lozinka/nova?t=x")).rejects.toMatchObject({ code: "invalid" });
    await expect(data.sendPasswordResetMail(ccUserId, "http://localhost:3020.evil.example/x")).rejects.toMatchObject({ code: "invalid" });
    await expect(data.sendPasswordResetMail("gibt-es-nicht", LINK)).rejects.toMatchObject({ code: "not_found" });
    for (let i = 0; i < 3; i++) await data.sendPasswordResetMail(ccUserId, LINK);
    await expect(data.sendPasswordResetMail(ccUserId, LINK)).rejects.toMatchObject({ code: "rate_limited" });
    setMockUserStatus(ccUserId, "blocked");
    await expect(data.sendPasswordResetMail(ccUserId, LINK)).rejects.toMatchObject({ code: "not_found" });
  });

  it("scheitert der Versand (502, 404, 429), bleibt die Antwort an den Besucher dieselbe – nur das Protokoll weiß es", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await registerUser("test");
    const blocked = await registerUser("test");
    setMockUserStatus(findUserById(blocked.user.id)?.cc_user_id ?? "", "blocked");
    const before = emls().length;

    await withDriver(async () => {
      process.env.APEX_CC_MOCK_CASE = "mail_failed";
      expect(await requestPasswordReset({ email: failed.email }, { ...META, ip: "192.0.2.11" })).toEqual({ ok: true });
      await vi.waitFor(() => expect(auditRows("mail_failed").some((r) => r.user_id === failed.user.id)).toBe(true), { timeout: 3000 });
      delete process.env.APEX_CC_MOCK_CASE;

      expect(await requestPasswordReset({ email: blocked.email }, { ...META, ip: "192.0.2.12" })).toEqual({ ok: true });
      await vi.waitFor(() => expect(auditRows("mail_failed").some((r) => r.user_id === blocked.user.id)).toBe(true), { timeout: 3000 });
      expect(await requestPasswordReset({ email: "niemand@test.example" }, { ...META, ip: "192.0.2.13" })).toEqual({ ok: true });
    });

    expect(emls().length).toBe(before);
    const rows = auditRows("mail_failed");
    expect(rows.find((r) => r.user_id === failed.user.id)?.detail).toContain("mail_failed");
    expect(rows.find((r) => r.user_id === blocked.user.id)?.detail).toContain("not_found");
    // im Protokoll stehen weder Link noch Token
    expect(JSON.stringify(rows)).not.toContain("/lozinka/nova");
    expect(JSON.stringify(spy.mock.calls)).not.toContain("/lozinka/nova");
    spy.mockRestore();
  });
});
