import "server-only";
import { NextResponse } from "next/server";
import { CcError, isCcError } from "./cc/errors";
import { logError } from "./log";
import { getSession, sameOrigin } from "./request";
import type { ActiveSession } from "./session";

/**
 * Rahmen für Route-Handler unter /api. Jeder Handler läuft hierdurch:
 *
 * - schreibende Aufrufe (alles außer GET/HEAD) nur mit passender Herkunft, sonst 403,
 * - mit `auth: true` nur mit gültiger Sitzung, sonst 401,
 * - Fehler der Datenschicht werden in eine neutrale Antwort übersetzt (nie fremde Fehlertexte,
 *   nie Schlüssel); 401 vom Control Center heißt: Sitzung beendet,
 * - Antworten werden nie zwischengespeichert.
 *
 * Es gibt keinen allgemeinen Durchreicher: Jede Adresse unter /api hat ihren eigenen Handler mit
 * festem Aufruf der Datenschicht.
 */

type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "conflict"
  | "too_large"
  | "unsupported_type"
  | "rate_limited"
  | "mail_unavailable"
  | "unavailable";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export function apiError(status: number, code: ErrorCode, extra?: { fields?: Record<string, string>; retryAfter?: number }) {
  const headers: Record<string, string> = { ...NO_STORE };
  if (extra?.retryAfter) headers["Retry-After"] = String(extra.retryAfter);
  return NextResponse.json({ error: { code, ...(extra?.fields ? { fields: extra.fields } : {}) } }, { status, headers });
}

export function apiJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

function fromCcError(err: CcError) {
  switch (err.code) {
    case "unauthorized":
      return apiError(401, "unauthorized");
    case "not_found":
      return apiError(404, "not_found");
    case "invalid":
      return apiError(400, "invalid", { fields: err.fields });
    case "conflict":
      return apiError(409, "conflict");
    case "too_large":
      return apiError(413, "too_large");
    case "unsupported_type":
      return apiError(415, "unsupported_type");
    case "rate_limited":
      return apiError(429, "rate_limited", { retryAfter: err.retryAfterSeconds ?? 30 });
    case "mail_unavailable":
      // Mailserver des Kunden nicht erreichbar – eigener Code, damit die Oberfläche es so sagen kann
      return apiError(502, "mail_unavailable");
    default:
      return apiError(503, "unavailable");
  }
}

type Handler<S> = (request: Request, session: S) => Promise<Response> | Response;

export function apiRoute(options: { auth: true }, handler: Handler<ActiveSession>): (request: Request) => Promise<Response>;
export function apiRoute(options: { auth: false }, handler: Handler<null>): (request: Request) => Promise<Response>;
export function apiRoute(options: { auth: boolean }, handler: Handler<never>): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    try {
      const writing = request.method !== "GET" && request.method !== "HEAD";
      if (writing && !(await sameOrigin())) return apiError(403, "forbidden");
      const session = options.auth ? await getSession() : null;
      if (options.auth && !session) return apiError(401, "unauthorized");
      return await (handler as Handler<ActiveSession | null>)(request, session);
    } catch (err) {
      if (isCcError(err)) return fromCcError(err);
      logError("api", err instanceof Error ? err.message : "unbekannter Fehler");
      return apiError(503, "unavailable");
    }
  };
}
