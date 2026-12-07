/**
 * Herkunftsprüfung für schreibende Aufrufe (Formulare, Server-Aktionen, Route-Handler).
 * Ein Browser schickt bei jedem POST die Kopfzeile „Origin“. Stimmt sie nicht mit der Adresse
 * des Panels überein, kommt der Aufruf von einer fremden Seite und wird abgelehnt.
 */

export interface OriginInput {
  /** Kopfzeile Origin */
  origin: string | null;
  /** Kopfzeile Sec-Fetch-Site (moderne Browser) */
  secFetchSite: string | null;
  /** Kopfzeile Host (bzw. X-Forwarded-Host hinter dem Proxy) */
  host: string | null;
  /** Kopfzeile X-Forwarded-Proto hinter dem Proxy */
  forwardedProto: string | null;
  /** PORTAL_ORIGIN, falls gesetzt – dann gilt nur diese Adresse */
  configuredOrigin: string | null;
}

function normalize(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function isSameOrigin(input: OriginInput): boolean {
  const site = input.secFetchSite?.trim().toLowerCase() ?? null;
  // Der Browser sagt ausdrücklich „von einer anderen Seite“.
  if (site && site !== "same-origin") return false;

  const rawOrigin = input.origin?.trim() ?? "";
  if (!rawOrigin || rawOrigin === "null") {
    // Kein Origin: nur gelten lassen, wenn der Browser „same-origin“ bestätigt.
    return site === "same-origin";
  }
  const origin = normalize(rawOrigin);
  if (!origin) return false;

  if (input.configuredOrigin) {
    return origin === normalize(input.configuredOrigin);
  }

  // Ohne eingestellte Adresse (Entwicklung): Origin muss zum Host der Anfrage passen.
  const host = input.host?.trim().toLowerCase();
  if (!host) return false;
  const originUrl = new URL(origin);
  if (originUrl.host.toLowerCase() !== host) return false;
  const proto = input.forwardedProto?.split(",")[0]?.trim().toLowerCase();
  if (proto && `${proto}:` !== originUrl.protocol) return false;
  return true;
}
