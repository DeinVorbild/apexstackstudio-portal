import "server-only";
import path from "node:path";

/**
 * Alle Umgebungsvariablen des Panels an einer Stelle. Wird bei jedem Aufruf neu gelesen
 * (billig, und Tests können Werte umstellen). Geheimnisse verlassen dieses Modul nur über
 * `ccServiceKey()` und `keySecretRaw()` – nie über Protokoll oder Fehlermeldungen.
 */

function flag(name: string): boolean {
  const v = process.env[name]?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function text(name: string): string | null {
  const v = process.env[name]?.trim();
  return v ? v : null;
}

function resolvePath(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(process.cwd(), value);
}

/** Öffentliche Adresse des Panels (z. B. https://portal.apexstackstudio.com). Nur Schema + Host + Port. */
export function portalOrigin(): string | null {
  const raw = text("PORTAL_ORIGIN");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Adresse für Links in E-Mails. Nie aus dem Host-Header der Anfrage (sonst ließen sich Links fälschen). */
export function publicBaseUrl(): string {
  return portalOrigin() ?? "http://localhost:3020";
}

export function dbPath(): string {
  return resolvePath(text("PORTAL_DB_PATH") ?? ".data/portal.db");
}

/** Hinter nginx: Adresse des Besuchers aus X-Real-IP / X-Forwarded-For lesen. Ohne Proxy nie vertrauen. */
export function trustProxy(): boolean {
  return flag("PORTAL_TRUST_PROXY");
}

export function mockEnabled(): boolean {
  return flag("APEX_CC_MOCK");
}

export function mockStatePath(): string {
  return resolvePath(text("APEX_CC_MOCK_PATH") ?? ".data/mock.json");
}

/** Schaltbare Fehlerfälle der Beispieldaten, durch Komma getrennt (siehe README). */
export function mockCases(): Set<string> {
  const raw = text("APEX_CC_MOCK_CASE") ?? "";
  const alias: Record<string, string> = {
    "401": "unauthorized",
    blocked: "unauthorized",
    "429": "rate_limited",
    "500": "error",
    "502": "mail_failed",
  };
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase().replaceAll("-", "_"))
      .filter(Boolean)
      .map((s) => alias[s] ?? s),
  );
}

/** Basis-Adresse der Kunden-Schnittstelle, z. B. http://127.0.0.1:4100/api/portal/v1 */
export function ccUrl(): string | null {
  const raw = text("APEX_CC_URL");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return raw.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Dienstschlüssel des Panels (cps_…). Gilt NUR für Einladungen (prüfen, einlösen) und die Passwort-Mail.
 * Steht ausschließlich in der Server-Konfiguration, nie im Code, nie im Protokoll.
 */
export function ccServiceKey(): string | null {
  const raw = process.env.APEX_CC_SERVICE_KEY?.trim();
  return raw ? raw : null;
}

/** Geheimnis zum Verschlüsseln der Kundenschlüssel: 32 Byte, base64. Wird nur in crypto.ts gelesen. */
export function keySecretRaw(): string | null {
  const raw = process.env.APEX_CC_KEY_SECRET?.trim();
  return raw ? raw : null;
}

export interface MailConfig {
  /** file = in den Postausgang schreiben · controlCenter = das Control Center verschickt */
  driver: "file" | "controlCenter";
  outboxDir: string;
  /** nur für den Treiber `file` (Absender-Zeile der geschriebenen Mail) */
  fromAddress: string;
}

export function mail(): MailConfig {
  const wanted = text("MAIL_DRIVER")?.toLowerCase().replace(/[-_]/g, "");
  const driver =
    wanted === "file" ? "file" : wanted === "controlcenter" ? "controlCenter" : mockEnabled() ? "file" : "controlCenter";
  return {
    driver,
    outboxDir: resolvePath(text("MAIL_OUTBOX_DIR") ?? ".data/outbox"),
    fromAddress: text("MAIL_FROM_ADDRESS") ?? "portal@localhost",
  };
}
