import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";

/**
 * Bremsen gegen Ausprobieren. Alles liegt in der Tabelle login_attempts (Schlüssel, Zeitpunkt):
 *
 * - Kontosperre je E-Mail: 5 Fehlversuche innerhalb von 15 Minuten → 15 Minuten Sperre ab dem
 *   fünften Fehlversuch. Während der Sperre wird nichts weiter gezählt.
 * - Bremse je IP-Adresse: höchstens 30 Fehlversuche in 15 Minuten, über alle E-Mails hinweg.
 *   Nur wenn die Adresse verlässlich bekannt ist (hinter nginx mit PORTAL_TRUST_PROXY=1).
 * - Allgemeine Zähler (`allow`) für „Passwort vergessen“ und das Prüfen von Einladungen.
 */

export const LOCK_MAX_FAILURES = 5;
export const LOCK_WINDOW_MS = 15 * 60_000;
export const LOCK_DURATION_MS = 15 * 60_000;
export const IP_MAX_FAILURES = 30;
export const IP_WINDOW_MS = 15 * 60_000;

/** E-Mail nie im Klartext als Schlüssel (auch Tippfehler und fremde Adressen landen hier). */
export function emailKey(email: string): string {
  return `email:${createHash("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex")}`;
}

export function ipKey(ip: string): string {
  return `ip:${ip}`;
}

function times(key: string, since: number): number[] {
  const rows = db()
    .prepare("SELECT at FROM login_attempts WHERE key = ? AND at > ? ORDER BY at DESC")
    .all(key, since) as Array<{ at: number }>;
  return rows.map((r) => r.at);
}

export interface LockState {
  locked: boolean;
  /** Ende der Sperre (ms seit 1970) oder 0 */
  until: number;
}

/** Gesperrt, wenn der jüngste Fehlversuch der fünfte innerhalb von 15 Minuten war und noch keine 15 Minuten her ist. */
export function emailLock(key: string, now = Date.now()): LockState {
  const recent = times(key, now - LOCK_WINDOW_MS - LOCK_DURATION_MS);
  const latest = recent[0];
  if (latest === undefined) return { locked: false, until: 0 };
  const inWindow = recent.filter((at) => at > latest - LOCK_WINDOW_MS).length;
  const until = latest + LOCK_DURATION_MS;
  if (inWindow >= LOCK_MAX_FAILURES && now < until) return { locked: true, until };
  return { locked: false, until: 0 };
}

export function ipLock(key: string, now = Date.now()): LockState {
  const recent = times(key, now - IP_WINDOW_MS);
  if (recent.length < IP_MAX_FAILURES) return { locked: false, until: 0 };
  const oldestCounting = recent[IP_MAX_FAILURES - 1] ?? now;
  return { locked: true, until: oldestCounting + IP_WINDOW_MS };
}

export function recordFailure(key: string, now = Date.now()): void {
  db().prepare("INSERT INTO login_attempts (key, at) VALUES (?, ?)").run(key, now);
}

export function clearFailures(key: string): void {
  db().prepare("DELETE FROM login_attempts WHERE key = ?").run(key);
}

/**
 * Allgemeiner Zähler: erlaubt höchstens `max` Aufrufe je `windowMs`. Zählt den Aufruf mit,
 * wenn er erlaubt ist.
 */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const used = times(key, now - windowMs).length;
  if (used >= max) return false;
  recordFailure(key, now);
  return true;
}

export function purgeOldAttempts(now = Date.now()): void {
  db().prepare("DELETE FROM login_attempts WHERE at <= ?").run(now - 24 * 3600_000);
}
