import "server-only";
import { redirect } from "next/navigation";
import { CcError, isCcError } from "./cc/errors";
import { logError } from "./log";

/**
 * Daten für eine Seite laden, ohne dass die Seite an einer Störung zerbricht.
 *
 * - 401 vom Control Center (Zugang gesperrt): Die Sitzung ist schon beendet (panelFor) → zur
 *   Anmeldung mit Hinweis.
 * - vorübergehende Störung (429, 5xx, Zeitlimit, noch nicht gebaut): `{ ok: false }` → die Seite
 *   zeigt eine neutrale Meldung statt Zahlen.
 * - „gibt es nicht“ wird weitergereicht, damit die Seite 404 zeigen kann.
 */
export type Loaded<T> = { ok: true; data: T } | { ok: false; code: CcError["code"] };

export async function load<T>(what: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await what() };
  } catch (err) {
    if (isCcError(err)) {
      if (err.code === "unauthorized") redirect("/prijava?stanje=iskljucen");
      if (err.code !== "not_found" && err.code !== "not_available") logError("daten", err.message);
      return { ok: false, code: err.code };
    }
    throw err;
  }
}
