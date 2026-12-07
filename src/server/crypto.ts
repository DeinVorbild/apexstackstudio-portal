import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { keySecretRaw } from "./env";

/**
 * Verschlüsselung der Kundenschlüssel (cpk_…) für die Datenbank: AES-256-GCM mit dem Geheimnis
 * APEX_CC_KEY_SECRET (32 Byte, base64). Ohne dieses Geheimnis ist der gespeicherte Wert wertlos –
 * wer nur die Datenbankdatei hat, kommt nicht an die Schlüssel.
 *
 * Format: `v1.<iv>.<daten>.<prüfwert>` (jeweils base64url). Jeder Wert ist an seinen Benutzer
 * gebunden (zusätzliche Daten = Kennung des Panel-Benutzers): Ein Eintrag lässt sich nicht in die
 * Zeile eines anderen Benutzers kopieren.
 *
 * `key_last4` wird getrennt gespeichert, damit sich ein Schlüssel wiedererkennen lässt, ohne ihn
 * zu entschlüsseln.
 */

const VERSION = "v1";
const AAD_PREFIX = "apex-portal:kundenschluessel:v1:";

export class KeySecretError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeySecretError";
  }
}

/** Liest das Geheimnis. Die Fehlermeldung nennt nie den Wert. */
export function loadKeySecret(raw: string | null = keySecretRaw()): Buffer {
  if (!raw) throw new KeySecretError("APEX_CC_KEY_SECRET fehlt (32 Byte, base64) – siehe README");
  const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    throw new KeySecretError("APEX_CC_KEY_SECRET ist kein gültiges base64");
  }
  const secret = Buffer.from(normalized, "base64");
  if (secret.length !== 32) {
    throw new KeySecretError("APEX_CC_KEY_SECRET muss genau 32 Byte lang sein (openssl rand -base64 32)");
  }
  return secret;
}

function aad(boundTo: string): Buffer {
  return Buffer.from(AAD_PREFIX + boundTo, "utf8");
}

/** Verschlüsselt einen Kundenschlüssel für den Benutzer `boundTo`. */
export function encryptKey(plain: string, boundTo: string, secret: Buffer = loadKeySecret()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(aad(boundTo));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), data.toString("base64url"), tag.toString("base64url")].join(".");
}

/**
 * Entschlüsselt. Wirft bei falschem Geheimnis, verändertem Wert oder falschem Benutzer –
 * die Fehlermeldung enthält nie Schlüsselmaterial.
 */
export function decryptKey(ciphertext: string, boundTo: string, secret: Buffer = loadKeySecret()): string {
  const parts = ciphertext.split(".");
  const [version, ivPart, dataPart, tagPart] = parts;
  if (parts.length !== 4 || version !== VERSION || !ivPart || !dataPart || !tagPart) {
    throw new KeySecretError("gespeicherter Schlüssel hat ein unbekanntes Format");
  }
  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new KeySecretError("gespeicherter Schlüssel ist beschädigt");
  try {
    const decipher = createDecipheriv("aes-256-gcm", secret, iv);
    decipher.setAAD(aad(boundTo));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new KeySecretError("gespeicherter Schlüssel lässt sich nicht entschlüsseln");
  }
}

export function keyLast4(key: string): string {
  return key.slice(-4);
}

/**
 * Hülle um ein Geheimnis im Arbeitsspeicher. Landet sie versehentlich in einem Protokoll, in
 * JSON oder in einer Fehlermeldung, steht dort nur „[geheim]“. Den Wert gibt allein `reveal()`
 * heraus – das ruft nur der Transport zum Control Center auf.
 */
export class Secret {
  readonly #value: string;
  constructor(value: string) {
    this.#value = value;
  }
  reveal(): string {
    return this.#value;
  }
  toString(): string {
    return "[geheim]";
  }
  toJSON(): string {
    return "[geheim]";
  }
  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return "[geheim]";
  }
}
