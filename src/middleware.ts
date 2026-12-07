import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, HSTS_VALUE } from "@/lib/security-headers";
import {
  SESSION_TOKEN_PATTERN,
  cookieIsSecure,
  sessionCookieName,
  sessionCookieOptions,
} from "@/lib/session-cookie";

/**
 * Läuft vor jeder Seite:
 * 1. Content-Security-Policy mit einem frischen Nonce je Anfrage (Next versieht seine eigenen
 *    Skripte damit), dazu HSTS, wenn das Panel über https läuft.
 * 2. Sitzungs-Cookie verlängern: Die Sitzung gilt 30 Tage ab der letzten Nutzung – also muss auch
 *    das Cookie im Browser mitwandern. Geprüft wird das Token hier NICHT (das macht der Server
 *    bei jeder Seite); es wird nur mit neuer Laufzeit zurückgegeben.
 * 3. Auf der Registrierungsseite das Einladungs-Token intern weiterreichen, damit die Seite gleich
 *    in der Sprache des Kunden erscheint.
 *
 * Die festen Kopfzeilen (nosniff, kein Einbetten, noindex …) setzt next.config.ts für alle Antworten.
 */

const INVITE_HEADER = "x-portal-invite";
const INVITE_TOKEN = /^[A-Za-z0-9_-]{20,200}$/;

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const configuredOrigin = process.env.PORTAL_ORIGIN?.trim() || null;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const secure = cookieIsSecure(configuredOrigin, host);
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV !== "production", https: secure });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  // nie vom Browser übernehmen
  requestHeaders.delete(INVITE_HEADER);
  if (request.nextUrl.pathname === "/registracija") {
    const token = request.nextUrl.searchParams.get("t");
    if (token && INVITE_TOKEN.test(token)) requestHeaders.set(INVITE_HEADER, token);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (secure) response.headers.set("Strict-Transport-Security", HSTS_VALUE);

  if (request.method === "GET" && !request.headers.has("next-router-prefetch")) {
    const name = sessionCookieName(secure);
    const token = request.cookies.get(name)?.value;
    if (token && SESSION_TOKEN_PATTERN.test(token)) {
      response.cookies.set(name, token, sessionCookieOptions(secure));
    }
  }
  return response;
}

export const config = {
  matcher: [
    // alles außer API, Mail-Rahmen (eigene CSP), statischen Dateien und Bildern
    "/((?!api/|okvir/|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|app-icon-192.png|app-icon-512.png|manifest.webmanifest|robots.txt).*)",
  ],
};
