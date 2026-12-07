import "server-only";
import { audit } from "./audit";
import { panelData, panelFor, isCcError } from "./cc/client";
import type { InvitationInfo } from "./cc/types";
import { encryptKey, keyLast4, loadKeySecret } from "./crypto";
import { db } from "./db";
import { publicBaseUrl } from "./env";
import { logError } from "./log";
import { mailDriver, sendPasswordResetMail } from "./mail";
import { burnPasswordTime, hashPassword, verifyPassword } from "./password";
import {
  allow,
  clearFailures,
  emailKey,
  emailLock,
  ipKey,
  ipLock,
  purgeOldAttempts,
  recordFailure,
} from "./ratelimit";
import {
  createSession,
  deleteSession,
  deleteSessionsOfUser,
  hashToken,
  newToken,
  purgeExpiredSessions,
  type SessionUser,
} from "./session";
import {
  findUserByEmail,
  findUserById,
  insertUser,
  isInvitationUsed,
  markInvitationUsed,
  normalizeEmail,
  setLanguage,
  setPasswordHash,
  syncCustomer,
  touchLogin,
  type UserRow,
} from "./users";
import { isLang, type Lang } from "@/lib/langs";
import {
  emailSchema,
  invitationTokenSchema,
  nameSchema,
  passwordSchema,
  tokenSchema,
} from "@/lib/validation";

/**
 * Anmeldung des Panels: Registrierung über Einladung, Anmelden, Abmelden, Passwort ändern und
 * zurücksetzen. Diese Funktionen kennen weder Cookies noch Formulare – sie bekommen fertige Werte
 * und liefern ein Ergebnis. Das Drumherum steht in src/app/actions.
 *
 * Grundsätze:
 * - „E-Mail unbekannt“ und „Passwort falsch“ sind von außen nicht zu unterscheiden: gleiche
 *   Meldung, gleiche Rechenzeit (auch ohne Konto wird ein Passwort-Hash geprüft).
 * - Fehlversuche zählen je E-Mail und je IP-Adresse (src/server/ratelimit.ts).
 * - Im Protokoll (audit) stehen nie Passwörter, Token oder Schlüssel.
 */

export interface RequestMeta {
  /** Adresse des Besuchers („local“, wenn sie nicht verlässlich bekannt ist) */
  ip: string;
  userAgent: string | null;
}

/** Platzhalter, wenn die Adresse des Besuchers nicht verlässlich bekannt ist (kein Proxy eingestellt). */
export const UNKNOWN_IP = "local";

/**
 * Bremse je IP-Adresse. Ist die Adresse unbekannt, gäbe es nur einen gemeinsamen Zähler für ALLE
 * Besucher – ein Einzelner könnte dann allen die Anmeldung sperren. In dem Fall greift die Bremse
 * je Adresse deshalb nicht; die Sperre je E-Mail und die Grenzen des Control Centers gelten weiter.
 */
function allowByIp(scope: string, meta: RequestMeta, max: number, windowMs: number): boolean {
  if (meta.ip === UNKNOWN_IP) return true;
  return allow(`${scope}:${ipKey(meta.ip)}`, max, windowMs);
}

export const RESET_TTL_MS = 60 * 60_000;
/** Mindestdauer von „Passwort vergessen“, damit die Antwortzeit kein Konto verrät */
const FORGOT_MIN_MS = 350;

function toSessionUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    language: row.language,
    customerNumber: row.customer_number,
    customerName: row.customer_name,
  };
}

function seconds(until: number): number {
  return Math.max(1, Math.ceil((until - Date.now()) / 1000));
}

// ---- Anmelden -------------------------------------------------------------------------------

export type LoginResult =
  | { ok: true; token: string; user: SessionUser }
  /** E-Mail unbekannt ODER Passwort falsch – bewusst nicht unterscheidbar */
  | { ok: false; reason: "invalid" }
  /** zu viele Fehlversuche */
  | { ok: false; reason: "locked"; retryAfterSeconds: number }
  /** Passwort stimmt, aber der Zugang ist gesperrt (im Panel oder im Control Center) */
  | { ok: false; reason: "refused" };

export async function login(input: { email: string; password: string }, meta: RequestMeta): Promise<LoginResult> {
  const email = normalizeEmail(input.email);
  const eKey = emailKey(email);
  const iKey = ipKey(meta.ip);

  const ipKnown = meta.ip !== UNKNOWN_IP;
  const ipState = ipKnown ? ipLock(iKey) : { locked: false, until: 0 };
  if (ipState.locked) {
    audit("login_locked", { detail: { by: "ip", ip: meta.ip } });
    return { ok: false, reason: "locked", retryAfterSeconds: seconds(ipState.until) };
  }
  const lock = emailLock(eKey);
  if (lock.locked) {
    audit("login_locked", { detail: { by: "email", ip: meta.ip } });
    return { ok: false, reason: "locked", retryAfterSeconds: seconds(lock.until) };
  }

  const user = emailSchema.safeParse(email).success ? findUserByEmail(email) : null;
  let passwordOk = false;
  if (user) passwordOk = await verifyPassword(user.password_hash, input.password);
  else await burnPasswordTime(input.password);

  if (!user || !passwordOk) {
    recordFailure(eKey);
    if (ipKnown) recordFailure(iKey);
    audit("login_failed", { userId: user?.id ?? null, detail: { ip: meta.ip } });
    const after = emailLock(eKey);
    if (after.locked) {
      audit("login_locked", { userId: user?.id ?? null, detail: { by: "email", ip: meta.ip } });
      return { ok: false, reason: "locked", retryAfterSeconds: seconds(after.until) };
    }
    return { ok: false, reason: "invalid" };
  }

  if (user.disabled_at !== null) {
    audit("login_refused", { userId: user.id, detail: { why: "panel", ip: meta.ip } });
    return { ok: false, reason: "refused" };
  }

  // Frische Prüfung beim Control Center: Ist der Kundenschlüssel noch gültig?
  // Nur ein ausdrückliches 401 verhindert die Anmeldung – eine Störung dort nicht.
  panelData().forgetUser(user.id);
  try {
    const me = await panelFor(user).getMe();
    if (me.customer.number !== user.customer_number || me.customer.name !== user.customer_name) {
      syncCustomer(user.id, me.customer);
    }
  } catch (err) {
    if (isCcError(err) && err.code === "unauthorized") {
      audit("login_refused", { userId: user.id, detail: { why: "control_center", ip: meta.ip } });
      return { ok: false, reason: "refused" };
    }
  }

  clearFailures(eKey);
  const session = createSession(user.id, meta.userAgent);
  touchLogin(user.id);
  purgeExpiredSessions();
  purgeOldAttempts();
  audit("login", { userId: user.id, detail: { ip: meta.ip } });
  const fresh = findUserById(user.id) ?? user;
  return { ok: true, token: session.token, user: toSessionUser(fresh) };
}

export function logout(token: string | null | undefined, userId?: string): void {
  deleteSession(token);
  if (userId) {
    panelData().forgetUser(userId);
    audit("logout", { userId });
  }
}

/**
 * „Überall abmelden“: beendet ALLE Sitzungen des Kontos, auch die aktuelle (auf jedem Gerät muss
 * man sich danach neu anmelden). Gibt die Zahl der beendeten Sitzungen zurück.
 */
export function logoutEverywhere(userId: string): number {
  const ended = deleteSessionsOfUser(userId);
  panelData().forgetUser(userId);
  audit("logout_everywhere", { userId, detail: { sessions: ended } });
  return ended;
}

// ---- Einladung und Registrierung ------------------------------------------------------------

export type InvitationCheck =
  | { ok: true; invitation: InvitationInfo }
  | { ok: false; reason: "invalid" | "unavailable" | "rate_limited" }
  /** Link wurde hier schon eingelöst, oder für die eingeladene Adresse gibt es schon ein Konto. */
  | { ok: false; reason: "used" };

function invitationFailure(err: unknown): "invalid" | "unavailable" | "rate_limited" {
  if (isCcError(err)) {
    if (err.code === "not_found" || err.code === "invalid") return "invalid";
    if (err.code === "rate_limited") return "rate_limited";
  } else {
    logError("einladung", err);
  }
  return "unavailable";
}

/** Prüft eine Einladung für die Registrierungsseite. */
export async function inspectInvitation(token: string | null | undefined, meta: RequestMeta): Promise<InvitationCheck> {
  if (!token || !invitationTokenSchema.safeParse(token).success) return { ok: false, reason: "invalid" };
  if (!allowByIp("invite", meta, 30, 10 * 60_000)) return { ok: false, reason: "rate_limited" };
  if (isInvitationUsed(token)) return { ok: false, reason: "used" };
  try {
    const invitation = await panelData().lookupInvitation(token);
    if (findUserByEmail(normalizeEmail(invitation.email))) return { ok: false, reason: "used" };
    return { ok: true, invitation };
  } catch (err) {
    const reason = invitationFailure(err);
    if (reason === "invalid") audit("invitation_invalid", { detail: { ip: meta.ip } });
    return { ok: false, reason };
  }
}

export type RegisterResult =
  | { ok: true; token: string; user: SessionUser }
  | {
      ok: false;
      reason: "invitation_invalid" | "invitation_used" | "email_taken" | "unavailable" | "rate_limited" | "input";
    };

/**
 * Registrierung über eine Einladung. Reihenfolge mit Absicht: Alles, was schiefgehen kann, wird
 * geprüft, BEVOR die Einladung eingelöst wird – der Kundenschlüssel kommt nur ein einziges Mal.
 */
export async function register(
  input: { token: string; name: string; password: string; language: Lang },
  meta: RequestMeta,
): Promise<RegisterResult> {
  const name = nameSchema.safeParse(input.name);
  const password = passwordSchema.safeParse(input.password);
  if (!invitationTokenSchema.safeParse(input.token).success) return { ok: false, reason: "invitation_invalid" };
  if (!name.success || !password.success || !isLang(input.language)) return { ok: false, reason: "input" };
  if (!allowByIp("register", meta, 10, 10 * 60_000)) return { ok: false, reason: "rate_limited" };
  if (isInvitationUsed(input.token)) return { ok: false, reason: "invitation_used" };

  const data = panelData();
  let invitation: InvitationInfo;
  try {
    invitation = await data.lookupInvitation(input.token);
  } catch (err) {
    const reason = invitationFailure(err);
    return { ok: false, reason: reason === "invalid" ? "invitation_invalid" : reason };
  }

  // Die Adresse steht durch die Einladung fest – nie aus dem Formular.
  const email = normalizeEmail(invitation.email);
  if (findUserByEmail(email)) return { ok: false, reason: "email_taken" };

  let secret: Buffer;
  try {
    secret = loadKeySecret();
  } catch (err) {
    logError("registrierung", err);
    return { ok: false, reason: "unavailable" };
  }
  const passwordHash = await hashPassword(password.data);

  let redeemed;
  try {
    redeemed = await data.redeemInvitation(input.token, email, name.data);
  } catch (err) {
    const reason = invitationFailure(err);
    return { ok: false, reason: reason === "invalid" ? "invitation_invalid" : reason };
  }

  let user: UserRow;
  try {
    user = insertUser({
      ccUserId: redeemed.userId,
      email,
      name: name.data,
      passwordHash,
      keyCiphertext: encryptKey(redeemed.key, redeemed.userId, secret),
      keyLast4: keyLast4(redeemed.key),
      customerNumber: redeemed.customer.number,
      customerName: redeemed.customer.name,
      language: input.language,
    });
  } catch (err) {
    // Sehr selten (z. B. dieselbe Adresse wurde in derselben Sekunde registriert). Die Einladung
    // ist dann verbraucht – Leo muss neu einladen. Der Schlüssel wird nirgends festgehalten.
    logError("registrierung", err instanceof Error ? err.message : "Konto nicht angelegt");
    audit("register_failed", { detail: { why: "insert", ip: meta.ip } });
    return { ok: false, reason: "unavailable" };
  }

  markInvitationUsed(input.token, user.id);
  const session = createSession(user.id, meta.userAgent);
  touchLogin(user.id);
  audit("register", { userId: user.id, detail: { ip: meta.ip, customer: user.customer_number } });
  return { ok: true, token: session.token, user: toSessionUser(user) };
}

// ---- Passwort zurücksetzen ------------------------------------------------------------------

async function atLeast(started: number, ms: number): Promise<void> {
  const rest = ms - (Date.now() - started);
  if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest));
}

export type ForgotResult = { ok: true } | { ok: false; reason: "rate_limited" };

/**
 * „Passwort vergessen“. Antwortet immer gleich – ob es das Konto gibt, erfährt nur das Postfach.
 * Das gilt auch, wenn der Versand scheitert (404, 429, 502 vom Control Center): Das steht nur im
 * Protokoll. Je E-Mail höchstens 3 Mails pro Stunde, je IP-Adresse höchstens 10 Anfragen pro Stunde.
 */
export async function requestPasswordReset(input: { email: string }, meta: RequestMeta): Promise<ForgotResult> {
  const started = Date.now();
  if (!allowByIp("forgot", meta, 10, 60 * 60_000)) return { ok: false, reason: "rate_limited" };

  const email = normalizeEmail(input.email);
  const user = emailSchema.safeParse(email).success ? findUserByEmail(email) : null;
  if (user && user.disabled_at === null && allow(`forgot:${emailKey(email)}`, 3, 60 * 60_000)) {
    const token = newToken();
    const now = Date.now();
    db().transaction(() => {
      // immer nur ein gültiger Link je Konto
      db().prepare("DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL").run(user.id);
      db()
        .prepare("INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
        .run(hashToken(token), user.id, now, now + RESET_TTL_MS);
    })();
    audit("password_reset_requested", { userId: user.id, detail: { ip: meta.ip } });

    const link = `${publicBaseUrl()}/lozinka/nova?t=${token}`;
    const sending = sendPasswordResetMail({
      ccUserId: user.cc_user_id,
      email: user.email,
      name: user.name,
      language: user.language,
      link,
      minutes: RESET_TTL_MS / 60_000,
    }).catch((err: unknown) => {
      // Der Besucher erfährt davon nichts (immer dieselbe Antwort) – nur das Protokoll.
      const why = isCcError(err) ? err.code : "error";
      logError("passwort-mail", `nicht verschickt (${why})`);
      audit("mail_failed", { userId: user.id, detail: { kind: "password_reset", why } });
    });
    // Datei schreiben geht sofort – abwarten. Der Weg über das Control Center kann dauern und
    // darf die Antwortzeit nicht verraten: Er läuft im Hintergrund weiter.
    if (mailDriver() === "file") await sending;
  }
  await atLeast(started, FORGOT_MIN_MS);
  return { ok: true };
}

interface ResetRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  used_at: number | null;
}

function findReset(token: string): ResetRow | null {
  if (!tokenSchema.safeParse(token).success) return null;
  const row = db().prepare("SELECT * FROM password_resets WHERE token_hash = ?").get(hashToken(token)) as
    | ResetRow
    | undefined;
  if (!row || row.used_at !== null || row.expires_at <= Date.now()) return null;
  return row;
}

/** Für die Seite „Neues Passwort“: Ist der Link noch gültig? */
export function isResetTokenValid(token: string | null | undefined): boolean {
  return !!token && findReset(token) !== null;
}

export type ResetResult = { ok: true } | { ok: false; reason: "token_invalid" | "input" | "rate_limited" };

/** Neues Passwort setzen. Der Link gilt 60 Minuten und genau einmal; danach sind alle Sitzungen beendet. */
export async function resetPassword(input: { token: string; password: string }, meta: RequestMeta): Promise<ResetResult> {
  if (!allowByIp("reset", meta, 20, 60 * 60_000)) return { ok: false, reason: "rate_limited" };
  const password = passwordSchema.safeParse(input.password);
  if (!password.success) return { ok: false, reason: "input" };
  const row = findReset(input.token);
  if (!row) {
    audit("password_reset_invalid", { detail: { ip: meta.ip } });
    return { ok: false, reason: "token_invalid" };
  }
  const user = findUserById(row.user_id);
  if (!user || user.disabled_at !== null) return { ok: false, reason: "token_invalid" };

  const passwordHash = await hashPassword(password.data);
  const claimed = db().transaction(() => {
    // „einmalig“ auch bei zwei gleichzeitigen Aufrufen: nur wer die Zeile als Erster entwertet, gewinnt
    const used = db()
      .prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
      .run(Date.now(), row.token_hash, Date.now());
    if (used.changes !== 1) return false;
    setPasswordHash(user.id, passwordHash);
    return true;
  })();
  if (!claimed) return { ok: false, reason: "token_invalid" };

  deleteSessionsOfUser(user.id);
  clearFailures(emailKey(user.email));
  panelData().forgetUser(user.id);
  audit("password_reset_done", { userId: user.id, detail: { ip: meta.ip } });
  return { ok: true };
}

// ---- Passwort ändern, Sprache ---------------------------------------------------------------

export type ChangePasswordResult = { ok: true } | { ok: false; reason: "wrong_current" | "input" | "same" };

/** Passwort ändern (angemeldet). Alle anderen Sitzungen des Kontos enden; die aktuelle bleibt. */
export async function changePassword(input: {
  userId: string;
  current: string;
  next: string;
  keepTokenHash?: string;
}): Promise<ChangePasswordResult> {
  const user = findUserById(input.userId);
  if (!user) return { ok: false, reason: "wrong_current" };
  if (!passwordSchema.safeParse(input.next).success) return { ok: false, reason: "input" };
  if (!(await verifyPassword(user.password_hash, input.current))) return { ok: false, reason: "wrong_current" };
  if (input.current === input.next) return { ok: false, reason: "same" };
  setPasswordHash(user.id, await hashPassword(input.next));
  deleteSessionsOfUser(user.id, input.keepTokenHash);
  db().prepare("DELETE FROM password_resets WHERE user_id = ?").run(user.id);
  audit("password_changed", { userId: user.id });
  return { ok: true };
}

/**
 * Sprache des Kontos ändern. Maßgeblich für die Oberfläche ist der Wert im Panel; das Control
 * Center wird mitgezogen, damit dessen E-Mails in derselben Sprache kommen (darf fehlschlagen).
 */
export async function changeLanguage(userId: string, language: Lang): Promise<void> {
  if (!isLang(language)) return;
  setLanguage(userId, language);
  audit("language_changed", { userId, detail: { language } });
  try {
    await panelFor({ id: userId }).updatePreferences({ language });
  } catch (err) {
    if (!(isCcError(err))) logError("sprache", err);
  }
}
