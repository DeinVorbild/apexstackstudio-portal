import { randomBytes } from "node:crypto";
import util from "node:util";
import { describe, expect, it } from "vitest";
import { decryptKey, encryptKey, keyLast4, KeySecretError, loadKeySecret, Secret } from "@/server/crypto";

const KEY = "cpk_test_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MA";

describe("Verschlüsselung der Kundenschlüssel (AES-256-GCM)", () => {
  it("hin und zurück ergibt wieder den Schlüssel", () => {
    const secret = randomBytes(32);
    const stored = encryptKey(KEY, "benutzer-1", secret);
    expect(stored.startsWith("v1.")).toBe(true);
    expect(stored).not.toContain(KEY);
    expect(stored).not.toContain("cpk_");
    expect(decryptKey(stored, "benutzer-1", secret)).toBe(KEY);
  });

  it("zweimal verschlüsselt ergibt verschiedene Werte (frischer Zufall je Eintrag)", () => {
    const secret = randomBytes(32);
    expect(encryptKey(KEY, "u", secret)).not.toBe(encryptKey(KEY, "u", secret));
  });

  it("falsches Geheimnis schlägt fehl", () => {
    const stored = encryptKey(KEY, "benutzer-1", randomBytes(32));
    expect(() => decryptKey(stored, "benutzer-1", randomBytes(32))).toThrow(KeySecretError);
  });

  it("veränderter Wert schlägt fehl", () => {
    const secret = randomBytes(32);
    const parts = encryptKey(KEY, "benutzer-1", secret).split(".");
    const data = Buffer.from(parts[2] ?? "", "base64url");
    data[0] = (data[0] ?? 0) ^ 0xff;
    parts[2] = data.toString("base64url");
    expect(() => decryptKey(parts.join("."), "benutzer-1", secret)).toThrow(KeySecretError);
  });

  it("ein Eintrag lässt sich nicht bei einem anderen Benutzer verwenden", () => {
    const secret = randomBytes(32);
    const stored = encryptKey(KEY, "benutzer-1", secret);
    expect(() => decryptKey(stored, "benutzer-2", secret)).toThrow(KeySecretError);
  });

  it("unbekanntes Format wird abgelehnt", () => {
    const secret = randomBytes(32);
    expect(() => decryptKey("kaputt", "u", secret)).toThrow(KeySecretError);
    expect(() => decryptKey("v2.a.b.c", "u", secret)).toThrow(KeySecretError);
  });

  it("Fehlermeldungen enthalten nie Schlüsselmaterial", () => {
    const secret = randomBytes(32);
    const stored = encryptKey(KEY, "benutzer-1", secret);
    try {
      decryptKey(stored, "benutzer-1", randomBytes(32));
      expect.unreachable();
    } catch (err) {
      const text = util.inspect(err, { depth: 5 });
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(secret.toString("base64"));
    }
  });

  it("das Geheimnis muss genau 32 Byte in base64 sein – die Meldung nennt den Wert nicht", () => {
    expect(loadKeySecret(randomBytes(32).toString("base64"))).toHaveLength(32);
    expect(() => loadKeySecret(null)).toThrow(/APEX_CC_KEY_SECRET fehlt/);
    const short = randomBytes(16).toString("base64");
    expect(() => loadKeySecret(short)).toThrow(/genau 32 Byte/);
    try {
      loadKeySecret(short);
    } catch (err) {
      expect(String(err)).not.toContain(short);
    }
    expect(() => loadKeySecret("kein base64 !!")).toThrow(KeySecretError);
  });

  it("key_last4 sind die letzten vier Zeichen", () => {
    expect(keyLast4(KEY)).toHaveLength(4);
    expect(keyLast4(KEY)).toBe(KEY.slice(-4));
  });

  it("die Hülle „Secret“ verrät den Wert weder in JSON noch im Protokoll", () => {
    const secret = new Secret(KEY);
    expect(secret.reveal()).toBe(KEY);
    expect(String(secret)).not.toContain(KEY);
    expect(JSON.stringify({ ctx: { key: secret } })).not.toContain("cpk_");
    expect(util.inspect({ key: secret }, { depth: 5, showHidden: true })).not.toContain("cpk_");
    expect(`${secret}`).toBe("[geheim]");
  });
});
