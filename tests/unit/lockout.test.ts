import { describe, expect, it, vi } from "vitest";
import { login } from "@/server/auth";
import { auditRows } from "@/server/audit";
import { db } from "@/server/db";
import { IP_MAX_FAILURES, emailKey, emailLock } from "@/server/ratelimit";
import { META, PASSWORD, registerUser } from "../helpers/users";

const MIN = 60_000;

async function fail(email: string, ip = META.ip) {
  return login({ email, password: "falsches-passwort" }, { ...META, ip });
}

describe("Anmeldung und Kontosperre", () => {
  it("richtiges Passwort meldet an", async () => {
    const { email } = await registerUser();
    const result = await login({ email, password: PASSWORD }, META);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(result.user.customerNumber).toBe("K-9001");
    }
  });

  it("E-Mail in anderer Schreibweise meldet ebenfalls an", async () => {
    const { email } = await registerUser();
    const result = await login({ email: `  ${email.toUpperCase()} `, password: PASSWORD }, META);
    expect(result.ok).toBe(true);
  });

  it("„E-Mail unbekannt“ und „Passwort falsch“ sind nicht zu unterscheiden", async () => {
    const { email } = await registerUser();
    const wrongPassword = await fail(email, "198.51.100.1");
    const unknownEmail = await fail("gibt-es-nicht@test.example", "198.51.100.2");
    expect(wrongPassword).toEqual({ ok: false, reason: "invalid" });
    expect(unknownEmail).toEqual(wrongPassword);
  });

  it("auch die Antwortzeit verrät nicht, ob es das Konto gibt", async () => {
    const { email } = await registerUser();
    await fail("aufwaermen@test.example", "198.51.100.9");
    const time = async (address: string, ip: string) => {
      const start = performance.now();
      await fail(address, ip);
      return performance.now() - start;
    };
    const known = await time(email, "198.51.100.3");
    const unknown = await time("niemand@test.example", "198.51.100.4");
    expect(unknown).toBeGreaterThan(known / 4);
    expect(unknown).toBeLessThan(known * 4 + 50);
  });

  it("5 Fehlversuche in 15 Minuten sperren die E-Mail für 15 Minuten – auch mit richtigem Passwort", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-11-10T08:00:00Z").getTime();
    vi.setSystemTime(start);
    const { email } = await registerUser();

    for (let i = 0; i < 4; i++) {
      vi.setSystemTime(start + i * MIN);
      expect(await fail(email)).toEqual({ ok: false, reason: "invalid" });
    }
    vi.setSystemTime(start + 4 * MIN);
    const fifth = await fail(email);
    expect(fifth).toMatchObject({ ok: false, reason: "locked" });
    if (!fifth.ok && fifth.reason === "locked") expect(fifth.retryAfterSeconds).toBe(15 * 60);

    // während der Sperre hilft auch das richtige Passwort nicht
    vi.setSystemTime(start + 10 * MIN);
    const during = await login({ email, password: PASSWORD }, META);
    expect(during).toMatchObject({ ok: false, reason: "locked" });
    if (!during.ok && during.reason === "locked") expect(during.retryAfterSeconds).toBe(9 * 60);

    // Versuche während der Sperre verlängern sie nicht
    vi.setSystemTime(start + 18 * MIN);
    expect(await fail(email)).toMatchObject({ ok: false, reason: "locked" });
    vi.setSystemTime(start + 19 * MIN - 1000);
    expect(emailLock(emailKey(email)).locked).toBe(true);

    // 15 Minuten nach dem fünften Fehlversuch ist die Sperre vorbei
    vi.setSystemTime(start + 19 * MIN + 1000);
    expect(emailLock(emailKey(email)).locked).toBe(false);
    const after = await login({ email, password: PASSWORD }, META);
    expect(after.ok).toBe(true);
  });

  it("die Sperre gilt 15 Minuten ab dem fünften Fehlversuch, auch wenn die ersten vier schon älter sind", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-11-10T09:00:00Z").getTime();
    vi.setSystemTime(start);
    const { email } = await registerUser();
    for (let i = 0; i < 4; i++) await fail(email);
    vi.setSystemTime(start + 14 * MIN);
    expect(await fail(email)).toMatchObject({ reason: "locked" });
    vi.setSystemTime(start + 20 * MIN); // die ersten vier sind jetzt älter als 15 Minuten
    expect(await login({ email, password: PASSWORD }, META)).toMatchObject({ reason: "locked" });
    vi.setSystemTime(start + 29 * MIN + 1000);
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(true);
  });

  it("Fehlversuche, die länger als 15 Minuten auseinanderliegen, sperren nicht", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-11-10T10:00:00Z").getTime();
    const { email } = await registerUser();
    for (let i = 0; i < 8; i++) {
      vi.setSystemTime(start + i * 4 * MIN); // alle 4 Minuten: nie fünf in einem 15-Minuten-Fenster
      expect(await fail(email)).toEqual({ ok: false, reason: "invalid" });
    }
  });

  it("eine erfolgreiche Anmeldung setzt den Zähler zurück", async () => {
    const { email } = await registerUser();
    for (let i = 0; i < 4; i++) await fail(email);
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(true);
    for (let i = 0; i < 4; i++) expect(await fail(email)).toEqual({ ok: false, reason: "invalid" });
  });

  it("auch unbekannte E-Mails werden gesperrt – so verrät die Sperre kein Konto", async () => {
    const email = "unbekannt@test.example";
    for (let i = 0; i < 4; i++) await fail(email, "198.51.100.20");
    expect(await fail(email, "198.51.100.20")).toMatchObject({ reason: "locked" });
  });

  it("die Sperre einer E-Mail trifft andere Konten nicht", async () => {
    const a = await registerUser();
    const b = await registerUser();
    for (let i = 0; i < 5; i++) await fail(a.email, "198.51.100.30");
    expect((await login({ email: b.email, password: PASSWORD }, { ...META, ip: "198.51.100.30" })).ok).toBe(true);
  });

  it("Bremse je IP-Adresse: zu viele Fehlversuche über viele E-Mails sperren die Adresse", async () => {
    const ip = "198.51.100.77";
    for (let i = 0; i < IP_MAX_FAILURES; i++) {
      expect(await fail(`ziel${i}@test.example`, ip)).toEqual({ ok: false, reason: "invalid" });
    }
    const { email } = await registerUser();
    // von dieser Adresse geht nichts mehr – von einer anderen schon
    expect(await login({ email, password: PASSWORD }, { ...META, ip })).toMatchObject({ reason: "locked" });
    expect((await login({ email, password: PASSWORD }, { ...META, ip: "198.51.100.78" })).ok).toBe(true);
  }, 60_000);

  it("das Protokoll hält Fehlversuche fest – ohne Passwort und ohne E-Mail im Klartext", async () => {
    const { email } = await registerUser();
    await login({ email, password: "streng-geheimes-falsches-passwort" }, META);
    const rows = JSON.stringify(auditRows());
    expect(rows).toContain("login_failed");
    expect(rows).not.toContain("streng-geheimes-falsches-passwort");
    const attempts = JSON.stringify(db().prepare("SELECT * FROM login_attempts").all());
    expect(attempts).not.toContain(email);
  });
});

describe("unbekannte Adresse des Besuchers (kein Proxy eingestellt)", () => {
  it("die Bremse je IP-Adresse greift dann nicht – sonst könnte einer allen die Anmeldung sperren", async () => {
    const unknown = { ip: "local", userAgent: null };
    for (let i = 0; i < IP_MAX_FAILURES + 5; i++) {
      expect(await login({ email: `irgendwer${i}@test.example`, password: "falsches-passwort" }, unknown)).toEqual({ ok: false, reason: "invalid" });
    }
    const { email } = await registerUser();
    expect((await login({ email, password: PASSWORD }, unknown)).ok).toBe(true);
    // die Sperre je E-Mail gilt weiter
    for (let i = 0; i < 5; i++) await login({ email, password: "falsches-passwort" }, unknown);
    expect(await login({ email, password: PASSWORD }, unknown)).toMatchObject({ reason: "locked" });
  }, 60_000);
});
