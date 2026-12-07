import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { SESSION_TOKEN_PATTERN, SESSION_TTL_SECONDS } from "@/lib/session-cookie";
import type { Lang } from "@/lib/langs";

/**
 * Sitzungen. Das Token (32 zufällige Byte) kennt nur der Browser; in der Datenbank steht
 * ausschließlich sein SHA-256. Gültig 30 Tage ab der letzten Nutzung (gleitend).
 *
 * `SessionUser` enthält bewusst weder den Kundenschlüssel noch sonst ein Geheimnis – dieses
 * Objekt darf in Seiten und Bausteine wandern.
 */

export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
/** So oft wird „zuletzt gesehen“ höchstens geschrieben. */
const TOUCH_EVERY_MS = 60_000;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  language: Lang;
  customerNumber: string;
  customerName: string;
}

export interface ActiveSession {
  user: SessionUser;
  tokenHash: string;
  createdAt: number;
  expiresAt: number;
  lastSeenAt: number;
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createSession(userId: string, userAgent: string | null): { token: string; expiresAt: number } {
  const token = newToken();
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  db()
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(hashToken(token), userId, now, expiresAt, now, userAgent ? userAgent.slice(0, 300) : null);
  return { token, expiresAt };
}

interface Row {
  token_hash: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
  id: string;
  email: string;
  name: string;
  language: Lang;
  customer_number: string;
  customer_name: string;
  disabled_at: number | null;
}

/**
 * Prüft ein Token aus dem Cookie. Liefert `null`, wenn es unbekannt, abgelaufen oder das Konto
 * gesperrt ist. Eine gültige Sitzung wird um 30 Tage verlängert.
 */
export function findSession(token: string | null | undefined): ActiveSession | null {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return null;
  const tokenHash = hashToken(token);
  const row = db()
    .prepare(
      `SELECT s.token_hash, s.created_at, s.expires_at, s.last_seen_at,
              u.id, u.email, u.name, u.language, u.customer_number, u.customer_name, u.disabled_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as Row | undefined;
  if (!row) return null;

  const now = Date.now();
  if (row.expires_at <= now || row.disabled_at !== null) {
    db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  let expiresAt = row.expires_at;
  let lastSeenAt = row.last_seen_at;
  if (now - row.last_seen_at >= TOUCH_EVERY_MS) {
    expiresAt = now + SESSION_TTL_MS;
    lastSeenAt = now;
    db().prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?").run(now, expiresAt, tokenHash);
  }

  return {
    tokenHash,
    createdAt: row.created_at,
    expiresAt,
    lastSeenAt,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      language: row.language,
      customerNumber: row.customer_number,
      customerName: row.customer_name,
    },
  };
}

export function deleteSession(token: string | null | undefined): void {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return;
  db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

/** Alle Sitzungen eines Benutzers beenden – optional bis auf die aktuelle. */
export function deleteSessionsOfUser(userId: string, exceptTokenHash?: string): number {
  if (exceptTokenHash) {
    return db().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").run(userId, exceptTokenHash).changes;
  }
  return db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId).changes;
}

export function purgeExpiredSessions(): number {
  return db().prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now()).changes;
}
