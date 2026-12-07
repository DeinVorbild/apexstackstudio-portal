import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { db } from "./db";
import type { Lang } from "@/lib/langs";

/**
 * Benutzerkonten des Panels. Zu jedem Konto gehört genau ein Kundenschlüssel (cpk_…) aus dem
 * Einlösen der Einladung – verschlüsselt in `key_ciphertext`, die letzten vier Zeichen getrennt
 * in `key_last4`.
 */

export interface UserRow {
  id: string;
  cc_user_id: string;
  email: string;
  name: string;
  password_hash: string;
  key_ciphertext: string;
  key_last4: string;
  customer_number: string;
  customer_name: string;
  language: Lang;
  created_at: number;
  last_login_at: number | null;
  disabled_at: number | null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function findUserByEmail(email: string): UserRow | null {
  const row = db().prepare("SELECT * FROM users WHERE email = ?").get(normalizeEmail(email)) as UserRow | undefined;
  return row ?? null;
}

export function findUserById(id: string): UserRow | null {
  const row = db().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  return row ?? null;
}

export interface NewUser {
  ccUserId: string;
  email: string;
  name: string;
  passwordHash: string;
  keyCiphertext: string;
  keyLast4: string;
  customerNumber: string;
  customerName: string;
  language: Lang;
}

export function insertUser(user: NewUser): UserRow {
  const id = randomUUID();
  db()
    .prepare(
      `INSERT INTO users (id, cc_user_id, email, name, password_hash, key_ciphertext, key_last4,
                          customer_number, customer_name, language, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      user.ccUserId,
      normalizeEmail(user.email),
      user.name,
      user.passwordHash,
      user.keyCiphertext,
      user.keyLast4,
      user.customerNumber,
      user.customerName,
      user.language,
      Date.now(),
    );
  const row = findUserById(id);
  if (!row) throw new Error("Benutzer wurde nicht angelegt");
  return row;
}

function invitationHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Merkt sich (nur als Hash), dass dieser Einladungslink hier eingelöst wurde. */
export function markInvitationUsed(token: string, userId: string): void {
  db()
    .prepare("INSERT OR IGNORE INTO used_invitations (token_hash, user_id, used_at) VALUES (?, ?, ?)")
    .run(invitationHash(token), userId, Date.now());
}

/** Wurde dieser Einladungslink hier schon eingelöst? */
export function isInvitationUsed(token: string): boolean {
  return db().prepare("SELECT 1 FROM used_invitations WHERE token_hash = ?").get(invitationHash(token)) !== undefined;
}

export function setPasswordHash(userId: string, passwordHash: string): void {
  db().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
}

export function setLanguage(userId: string, language: Lang): void {
  db().prepare("UPDATE users SET language = ? WHERE id = ?").run(language, userId);
}

export function touchLogin(userId: string): void {
  db().prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(Date.now(), userId);
}

/** Name und Nummer des Kunden können sich im Control Center ändern – bei der Anmeldung nachziehen. */
export function syncCustomer(userId: string, customer: { number: string; name: string }): void {
  db()
    .prepare("UPDATE users SET customer_number = ?, customer_name = ? WHERE id = ?")
    .run(customer.number, customer.name, userId);
}

/** Konto im Panel sperren bzw. entsperren (Betrieb; im Alltag sperrt Leo im Control Center). */
export function setDisabled(userId: string, disabled: boolean): void {
  db().prepare("UPDATE users SET disabled_at = ? WHERE id = ?").run(disabled ? Date.now() : null, userId);
  if (disabled) db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
