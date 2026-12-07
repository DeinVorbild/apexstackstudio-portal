import "server-only";
import { audit } from "../audit";
import { decryptKey, Secret } from "../crypto";
import { ccServiceKey, ccUrl, mockEnabled } from "../env";
import { logError } from "../log";
import { deleteSessionsOfUser } from "../session";
import { findUserById } from "../users";
import { withCache, type CachedPanelData } from "./cache";
import { CcError, isCcError } from "./errors";
import { MockAdapter } from "./mock/adapter";
import { mockRevision } from "./mock/store";
import { SESSION_FUNCTIONS, type BoundPanelData, type Ctx } from "./panel-data";
import { PortalV1Adapter } from "./portal-v1";

export { CcError, isCcError } from "./errors";
export type { BoundPanelData, Ctx, PanelData } from "./panel-data";
export type * from "./types";

/**
 * Datenschicht des Panels. Einzige Quelle aller Fachdaten ist das Control Center; welcher
 * Adapter antwortet, entscheidet APEX_CC_MOCK:
 *
 *   APEX_CC_MOCK=1  → Beispieldaten (./mock), ohne jede Verbindung nach außen
 *   sonst           → Kunden-Schnittstelle /api/portal/v1 (./portal-v1.ts) mit APEX_CC_URL und
 *                     APEX_CC_SERVICE_KEY
 */

type Kind = "mock" | "portalV1";
const store = globalThis as typeof globalThis & { __apexPanelData?: { kind: Kind; data: CachedPanelData } };

export function panelData(): CachedPanelData {
  const kind: Kind = mockEnabled() ? "mock" : "portalV1";
  const current = store.__apexPanelData;
  if (current && current.kind === kind) return current.data;
  const adapter =
    kind === "mock" ? new MockAdapter() : new PortalV1Adapter({ baseUrl: ccUrl(), serviceKey: ccServiceKey() });
  // Beispielmodus: Skripte ändern die Daten von außen – der Zwischenspeicher gilt nur, solange die Datei unverändert ist.
  const data = withCache(adapter, kind === "mock" ? { revision: mockRevision } : undefined);
  store.__apexPanelData = { kind, data };
  return data;
}

/** Nur für Tests: Adapter und Zwischenspeicher verwerfen. */
export function resetPanelData(): void {
  store.__apexPanelData = undefined;
}

/**
 * Die Datenschicht, fest gebunden an EIN Panel-Konto. Seiten und Route-Handler bekommen nur
 * dieses Objekt. Es gibt darin keinen Parameter, über den sich ein anderer Kunde angeben ließe:
 * Der Kundenschlüssel wird hier – und nur hier – anhand der Konto-Kennung aus der Sitzung aus der
 * Datenbank geholt und entschlüsselt. Er verlässt die Datenschicht nie.
 *
 * Antwortet das Control Center mit 401 (Schlüssel gesperrt oder ungültig), werden alle Sitzungen
 * dieses Kontos sofort beendet.
 */
export function panelFor(user: { id: string }): BoundPanelData {
  const data = panelData();

  const context = (): Ctx => {
    const row = findUserById(user.id);
    if (!row || row.disabled_at !== null) throw new CcError("unauthorized");
    try {
      return { key: new Secret(decryptKey(row.key_ciphertext, row.cc_user_id)), userId: row.id };
    } catch (err) {
      // Falsches oder fehlendes APEX_CC_KEY_SECRET: Störung des Panels, kein Grund zum Abmelden.
      logError("kundenschluessel", err instanceof Error && err.name === "KeySecretError" ? err.message : "nicht lesbar");
      throw new CcError("unavailable", { detail: "Kundenschlüssel nicht lesbar" });
    }
  };

  const bound: Record<string, unknown> = {};
  for (const name of SESSION_FUNCTIONS) {
    bound[name] = async (...args: unknown[]) => {
      try {
        const fn = data[name] as (ctx: Ctx, ...rest: unknown[]) => Promise<unknown>;
        return await fn.call(data, context(), ...args);
      } catch (err) {
        if (isCcError(err) && err.code === "unauthorized") {
          data.forgetUser(user.id);
          const ended = deleteSessionsOfUser(user.id);
          if (ended > 0) audit("session_ended_unauthorized", { userId: user.id, detail: { sessions: ended } });
        }
        throw err;
      }
    };
  }
  return bound as unknown as BoundPanelData;
}
