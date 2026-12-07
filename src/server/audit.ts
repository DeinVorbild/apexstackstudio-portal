import "server-only";
import { db } from "./db";

/**
 * Sicherheitsprotokoll. Enthält nie Passwörter, Token oder Zugangsdaten – Felder mit solchen
 * Namen werden vor dem Schreiben verworfen.
 */

export type AuditAction =
  | "register"
  | "register_failed"
  | "invitation_invalid"
  | "login"
  | "login_failed"
  | "login_locked"
  | "login_refused"
  | "logout"
  | "logout_everywhere"
  | "session_ended_unauthorized"
  | "password_reset_requested"
  | "password_reset_done"
  | "password_reset_invalid"
  | "password_changed"
  | "language_changed"
  | "origin_rejected"
  | "mail_failed";

const FORBIDDEN = /pass|token|secret|key|authorization|cookie/i;

type Detail = Record<string, string | number | boolean | null | undefined>;

export function audit(action: AuditAction, entry: { userId?: string | null; detail?: Detail } = {}): void {
  let detail: string | null = null;
  if (entry.detail) {
    const clean: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(entry.detail)) {
      if (v === undefined || FORBIDDEN.test(k)) continue;
      clean[k] = typeof v === "string" ? v.slice(0, 200) : v;
    }
    if (Object.keys(clean).length > 0) detail = JSON.stringify(clean);
  }
  db()
    .prepare("INSERT INTO audit (at, user_id, action, detail) VALUES (?, ?, ?, ?)")
    .run(Date.now(), entry.userId ?? null, action, detail);
}

export interface AuditRow {
  id: number;
  at: number;
  user_id: string | null;
  action: string;
  detail: string | null;
}

/** Für Tests und spätere Auswertung. */
export function auditRows(action?: AuditAction): AuditRow[] {
  if (action) return db().prepare("SELECT * FROM audit WHERE action = ? ORDER BY id").all(action) as AuditRow[];
  return db().prepare("SELECT * FROM audit ORDER BY id").all() as AuditRow[];
}
