import { isLang, type Lang } from "@/lib/langs";

/**
 * Angaben aus der Adresse (`?dana=30&sajt=…&mjesec=2026-10`, Projekt-Kennung, Monat im PDF-Pfad).
 * Alles wird streng geprüft: Fehlt eine Angabe, gilt die Vorgabe; ist sie vorhanden, aber nicht
 * genau in der erwarteten Form, gibt es `null` – die Seite antwortet dann mit „gibt es nicht“.
 * Welche Website, welcher Monat, welches Projekt dem Kunden gehört, entscheidet danach allein die
 * Liste, die das Control Center für den Schlüssel des angemeldeten Benutzers liefert.
 */

export type Raw = string | string[] | undefined;

export const VISITOR_RANGES = [7, 30, 90, 180] as const;
export const UPTIME_RANGES = [7, 30, 90] as const;
export const PROJECT_RANGES = [7, 30, 90] as const;

export type VisitorRange = (typeof VISITOR_RANGES)[number];
export type UptimeRange = (typeof UPTIME_RANGES)[number];
export type ProjectRange = (typeof PROJECT_RANGES)[number];

/** Zeitraum in Tagen: nur die angebotenen Werte, nur als reine Zahl. */
export function parseRange<T extends number>(raw: Raw, allowed: readonly T[], fallback: T): T | null {
  if (raw === undefined) return fallback;
  if (typeof raw !== "string" || !/^[1-9]\d{0,2}$/.test(raw)) return null;
  const value = Number(raw);
  return allowed.find((a) => a === value) ?? null;
}

const SITE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** Kennung einer Website der Besucherzählung. `undefined` = keine Angabe. */
export function parseSiteId(raw: Raw): string | null | undefined {
  if (raw === undefined) return undefined;
  return typeof raw === "string" && SITE_ID.test(raw) ? raw : null;
}

const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export function parseProjectId(raw: Raw): string | null {
  return typeof raw === "string" && PROJECT_ID.test(raw) ? raw : null;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Monat streng als `JJJJ-MM`. `undefined` = keine Angabe. */
export function parseMonth(raw: Raw): string | null | undefined {
  if (raw === undefined) return undefined;
  return typeof raw === "string" && MONTH.test(raw) ? raw : null;
}

/** Sprache eines PDF: nur me, en, de. `undefined` = keine Angabe. */
export function parseLang(raw: Raw | null): Lang | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  return isLang(raw) ? raw : null;
}

/** Adresse mit Angaben – Vorgaben werden weggelassen, damit Adressen kurz und eindeutig bleiben. */
export function withQuery(path: string, query: Record<string, string | number | null | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}
