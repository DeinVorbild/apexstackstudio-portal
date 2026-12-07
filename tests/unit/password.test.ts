import { describe, expect, it } from "vitest";
import { burnPasswordTime, hashPassword, verifyPassword, PASSWORD_MAX } from "@/server/password";

describe("Passwort-Hash (Argon2id)", () => {
  it("erzeugt einen Argon2id-Hash, der das Passwort nicht enthält", async () => {
    const hash = await hashPassword("mein-geheimes-passwort");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(hash).toContain("m=19456,t=2,p=1");
    expect(hash).not.toContain("mein-geheimes-passwort");
  });

  it("richtiges Passwort stimmt, falsches nicht", async () => {
    const hash = await hashPassword("mein-geheimes-passwort");
    expect(await verifyPassword(hash, "mein-geheimes-passwort")).toBe(true);
    expect(await verifyPassword(hash, "mein-geheimes-passwort ")).toBe(false);
    expect(await verifyPassword(hash, "")).toBe(false);
  });

  it("gleiches Passwort ergibt verschiedene Hashes (Salz)", async () => {
    expect(await hashPassword("gleich-gleich-gleich")).not.toBe(await hashPassword("gleich-gleich-gleich"));
  });

  it("kaputter Hash und überlange Eingabe ergeben einfach „falsch“", async () => {
    expect(await verifyPassword("kein-hash", "x")).toBe(false);
    const hash = await hashPassword("mein-geheimes-passwort");
    expect(await verifyPassword(hash, "a".repeat(PASSWORD_MAX + 1))).toBe(false);
  });

  it("ohne Konto wird trotzdem gerechnet (gleiche Antwortzeit)", async () => {
    await burnPasswordTime("irgendwas"); // erster Aufruf erzeugt den Vergleichs-Hash
    const t0 = performance.now();
    await burnPasswordTime("irgendwas");
    const dummy = performance.now() - t0;
    const hash = await hashPassword("mein-geheimes-passwort");
    const t1 = performance.now();
    await verifyPassword(hash, "falsch");
    const real = performance.now() - t1;
    // gleiche Größenordnung – beide prüfen einen Argon2id-Hash mit denselben Parametern
    expect(dummy).toBeGreaterThan(real / 4);
    expect(dummy).toBeLessThan(real * 4 + 50);
  });
});
