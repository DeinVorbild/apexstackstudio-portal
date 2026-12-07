import "server-only";
import { createHash } from "node:crypto";
import { CcError } from "./errors";
import type { Ctx, PanelData, SessionFunction } from "./panel-data";
import type { InvitationInfo } from "./types";

/**
 * Kleiner Zwischenspeicher je Benutzer, vor jedem Adapter.
 *
 * Warum: Das Control Center erlaubt je Schlüssel 120 Aufrufe pro Minute (Einladungen und
 * „Besucher heute“ nur 10). Häufiger zu fragen bringt ohnehin nichts – Besucherzahlen entstehen
 * dort stündlich neu, „Besucher heute“ wird dort selbst 5 Minuten gehalten
 * (docs/KUNDENPANEL-SCHNITTSTELLE.md, „Fehler und Grenzen“ und die Hinweise je Endpunkt).
 *
 * Sicherheit:
 * - Der Eintrag gehört immer genau einem Panel-Konto (users.id). Zwei Benutzer teilen sich nie
 *   einen Eintrag, auch nicht innerhalb desselben Kunden.
 * - Der Kundenschlüssel ist nie Teil des Speicherschlüssels.
 * - Fehler werden nicht aufbewahrt. Nach jedem schreibenden Aufruf eines Benutzers werden seine
 *   Einträge verworfen.
 * - Haltbarkeit kurz halten, wo es auf die Sperre ankommt: Ein gesperrter Benutzer bekommt bei
 *   der nächsten echten Abfrage 401 und wird abgemeldet – spätestens nach einer Minute.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Haltbarkeit je Funktion. Nicht aufgeführt = nie zwischenspeichern (Chat, Dateien, PDFs, Schreiben). */
export const CACHE_TTL_MS: Partial<Record<SessionFunction, number>> = {
  getMe: MINUTE,
  getOverview: MINUTE,
  getProjects: MINUTE,
  getWebsites: MINUTE,
  getUptime: MINUTE,
  getVisitors: 5 * MINUTE,
  getVisitorDetail: 5 * MINUTE,
  getVisitorsToday: 5 * MINUTE,
  getDomains: 10 * MINUTE,
  getMaintenance: 5 * MINUTE,
  getApps: 10 * MINUTE,
  getInvoices: 2 * MINUTE,
  getReports: 10 * MINUTE,
  getReport: 10 * MINUTE,
  getAppUsage: 10 * MINUTE,
  getActivity: 10 * MINUTE,
  getOffers: MINUTE,
  getApprovals: MINUTE,
  getRequests: MINUTE,
  getIssues: MINUTE,
  // Eine geöffnete Mail lädt die Seite zweimal (Kopf + Inhalt im Rahmen) – das zweite Mal aus dem Speicher
  getMailMessage: 30 * SECOND,
};

const WRITES: ReadonlySet<SessionFunction> = new Set<SessionFunction>([
  "updatePreferences",
  "sendChatMessage",
  "markChatRead",
  "uploadFile",
  "acceptOffer",
  "respondApproval",
  "createRequest",
  "withdrawRequest",
  "createIssue",
  "reopenIssue",
  "setMailFlags",
  "moveMail",
  "sendMail",
]);

/** Geprüfte Einladung kurz merken: Neuladen und Absenden der Seite kosten dann keinen weiteren Aufruf. */
const INVITATION_FOUND_MS = 2 * MINUTE;
/** Unbekanntes Token kurz merken, damit Neuladen das Control Center nicht bestürmt (Grenze 10/min). */
const INVITATION_MISSING_MS = 30 * SECOND;

/**
 * Das Control Center erlaubt für /invitations/* nur 10 Aufrufe pro Minute – für das ganze Panel.
 * Damit Neugierige auf der Registrierungsseite das nicht aufbrauchen, hält das Panel selbst
 * Abstand: höchstens 6 Prüfungen pro Minute, und Prüfen + Einlösen zusammen höchstens 9.
 */
const INVITATION_WINDOW_MS = MINUTE;
const INVITATION_MAX_LOOKUPS = 6;
const INVITATION_MAX_TOTAL = 9;

const MAX_ENTRIES = 2000;

interface Entry {
  expires: number;
  userId: string;
  /** Stand der Quelle, als der Eintrag entstand (siehe CacheOptions.revision) */
  revision: string;
  value: Promise<unknown>;
}

export interface CacheOptions {
  /**
   * Stand der Datenquelle als kurzer Text. Ändert er sich, gelten alle Einträge als veraltet.
   * Gebraucht im Beispielmodus: Dort ändern Skripte (`npm run mock:offer`, `mock:reply`) die
   * Daten von außen, und der laufende Server soll das beim nächsten Aufruf zeigen. Gegen das
   * Control Center gibt es keinen solchen Stand – dort gilt allein die Haltbarkeit.
   */
  revision?: () => string;
}

export interface CachedPanelData extends PanelData {
  /** Einträge eines Benutzers verwerfen (Abmelden, Sperre, frische Prüfung bei der Anmeldung). */
  forgetUser(userId: string): void;
  clear(): void;
}

function tokenId(token: string): string {
  return `einladung:${createHash("sha256").update(token, "utf8").digest("hex")}`;
}

export function withCache(adapter: PanelData, options: CacheOptions = {}): CachedPanelData {
  const entries = new Map<string, Entry>();
  const revision = options.revision ?? (() => "");

  const forget = (match: (e: Entry, key: string) => boolean) => {
    for (const [key, entry] of entries) if (match(entry, key)) entries.delete(key);
  };

  const makeRoom = () => {
    if (entries.size < MAX_ENTRIES) return;
    const now = Date.now();
    forget((e) => e.expires <= now);
    while (entries.size >= MAX_ENTRIES) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  };

  const remember = (key: string, userId: string, ttl: number, load: () => Promise<unknown>): Promise<unknown> => {
    const now = Date.now();
    const current = revision();
    const hit = entries.get(key);
    if (hit && hit.expires > now && hit.revision === current) return hit.value;
    makeRoom();
    const value = load();
    entries.set(key, { expires: now + ttl, userId, revision: current, value });
    return value;
  };

  const invitationCalls: Array<{ at: number; lookup: boolean }> = [];
  const invitationBudget = (lookup: boolean): void => {
    const now = Date.now();
    while (invitationCalls[0] && invitationCalls[0].at <= now - INVITATION_WINDOW_MS) invitationCalls.shift();
    const lookups = invitationCalls.filter((c) => c.lookup).length;
    if (invitationCalls.length >= INVITATION_MAX_TOTAL || (lookup && lookups >= INVITATION_MAX_LOOKUPS)) {
      const oldest = invitationCalls[0]?.at ?? now;
      throw new CcError("rate_limited", {
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + INVITATION_WINDOW_MS - now) / 1000)),
        detail: "Einladungen",
      });
    }
    invitationCalls.push({ at: now, lookup });
  };

  const extras = {
    forgetUser: (userId: string) => forget((e) => e.userId === userId),
    clear: () => {
      entries.clear();
      invitationCalls.length = 0;
    },
  };

  const lookupInvitation = (token: string): Promise<InvitationInfo> => {
    const key = tokenId(token);
    const value = remember(key, "", INVITATION_FOUND_MS, async () => {
      invitationBudget(true);
      return adapter.lookupInvitation(token);
    });
    value.catch((err: unknown) => {
      const entry = entries.get(key);
      if (entry?.value !== value) return;
      const missing = typeof err === "object" && err !== null && (err as { code?: unknown }).code === "not_found";
      // „gibt es nicht“ kurz merken, jede andere Störung sofort vergessen
      if (missing) entry.expires = Date.now() + INVITATION_MISSING_MS;
      else entries.delete(key);
    });
    return value as Promise<InvitationInfo>;
  };

  const redeemInvitation: PanelData["redeemInvitation"] = async (token, email, name) => {
    invitationBudget(false);
    try {
      return await adapter.redeemInvitation(token, email, name);
    } finally {
      entries.delete(tokenId(token));
    }
  };

  return new Proxy(adapter as CachedPanelData, {
    get(target, prop, receiver) {
      if (prop === "forgetUser" || prop === "clear") return extras[prop];
      if (prop === "lookupInvitation") return lookupInvitation;
      if (prop === "redeemInvitation") return redeemInvitation;
      const original = Reflect.get(target, prop, receiver) as unknown;
      if (typeof original !== "function" || typeof prop !== "string") return original;
      const name = prop as SessionFunction;
      const ttl = CACHE_TTL_MS[name];
      const fn = original as (ctx: Ctx, ...args: unknown[]) => Promise<unknown>;

      if (WRITES.has(name)) {
        return async (ctx: Ctx, ...args: unknown[]) => {
          try {
            return await fn.call(target, ctx, ...args);
          } finally {
            extras.forgetUser(ctx.userId);
          }
        };
      }
      if (!ttl) return fn.bind(target);

      return (ctx: Ctx, ...args: unknown[]) => {
        const key = JSON.stringify([ctx.userId, name, args]);
        const value = remember(key, ctx.userId, ttl, () => fn.call(target, ctx, ...args));
        // Fehler nie aufbewahren: beim nächsten Aufruf neu versuchen
        value.catch(() => {
          if (entries.get(key)?.value === value) entries.delete(key);
        });
        return value;
      };
    },
  });
}
