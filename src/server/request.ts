import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { audit } from "./audit";
import { UNKNOWN_IP, inspectInvitation, type InvitationCheck, type RequestMeta } from "./auth";
import { portalOrigin, trustProxy } from "./env";
import { findSession, type ActiveSession, type SessionUser } from "./session";
import { DEFAULT_LANG, LANG_COOKIE, isLang, type Lang } from "@/lib/langs";
import { isSameOrigin } from "@/lib/origin";
import { cookieIsSecure, sessionCookieName, sessionCookieOptions } from "@/lib/session-cookie";

/**
 * Alles, was die laufende Anfrage betrifft: Sitzungs-Cookie, angemeldeter Benutzer, Herkunft,
 * Adresse des Besuchers, Sprache. Nur für Server-Komponenten, Server-Aktionen und Route-Handler.
 */

async function secureCookies(): Promise<boolean> {
  const h = await headers();
  return cookieIsSecure(portalOrigin(), h.get("x-forwarded-host") ?? h.get("host"));
}

async function readSessionToken(): Promise<string | null> {
  const jar = await cookies();
  // Nur der Name, der zur Betriebsart passt – auf dem Server zählt allein das „__Host-“-Cookie.
  return jar.get(sessionCookieName(await secureCookies()))?.value ?? null;
}

/** Sitzung dieser Anfrage (je Anfrage nur einmal geprüft). */
export const getSession = cache(async (): Promise<ActiveSession | null> => {
  return findSession(await readSessionToken());
});

export async function getSessionUser(): Promise<SessionUser | null> {
  return (await getSession())?.user ?? null;
}

/** Für alle Seiten hinter der Anmeldung: ohne gültige Sitzung geht es zur Anmeldung. */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/prijava");
  return session.user;
}

/** Sitzungs-Cookie setzen (nur in Server-Aktionen und Route-Handlern möglich). */
export async function setSessionCookie(token: string): Promise<void> {
  const secure = await secureCookies();
  (await cookies()).set(sessionCookieName(secure), token, sessionCookieOptions(secure));
}

export async function clearSessionCookie(): Promise<string | null> {
  const secure = await secureCookies();
  const jar = await cookies();
  const name = sessionCookieName(secure);
  const token = jar.get(name)?.value ?? null;
  jar.set(name, "", { ...sessionCookieOptions(secure), maxAge: 0 });
  return token;
}

export async function setLangCookie(lang: Lang): Promise<void> {
  const secure = await secureCookies();
  (await cookies()).set(LANG_COOKIE, lang, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}

/** Adresse und Browser des Besuchers – für Bremsen und Protokoll. */
export async function requestMeta(): Promise<RequestMeta> {
  const h = await headers();
  let ip = UNKNOWN_IP;
  if (trustProxy()) {
    // Hinter nginx: X-Real-IP setzt der Proxy selbst; X-Forwarded-For nur als Ersatz (letzter Eintrag).
    const real = h.get("x-real-ip")?.trim();
    const forwarded = h.get("x-forwarded-for")?.split(",").pop()?.trim();
    const candidate = real || forwarded || "";
    if (/^[0-9a-fA-F:.]{3,45}$/.test(candidate)) ip = candidate;
  }
  return { ip, userAgent: h.get("user-agent") };
}

/**
 * Herkunftsprüfung für jeden schreibenden Aufruf. `false` = Aufruf kommt nicht von einer Seite
 * des Panels und wird abgelehnt (zusätzlich zur eingebauten Prüfung von Next bei Server-Aktionen).
 */
export async function sameOrigin(): Promise<boolean> {
  const h = await headers();
  const ok = isSameOrigin({
    origin: h.get("origin"),
    secFetchSite: h.get("sec-fetch-site"),
    host: h.get("x-forwarded-host") ?? h.get("host"),
    forwardedProto: h.get("x-forwarded-proto"),
    configuredOrigin: portalOrigin(),
  });
  if (!ok) audit("origin_rejected", { detail: { origin: h.get("origin") ?? "", site: h.get("sec-fetch-site") ?? "" } });
  return ok;
}

/** Einladung zu einem Token – je Anfrage nur einmal geprüft (Seite und Sprachwahl teilen sich das Ergebnis). */
export const invitationForRequest = cache(async (token: string): Promise<InvitationCheck> => {
  return inspectInvitation(token, await requestMeta());
});

/** Kopfzeile, in der die Middleware das Einladungs-Token der Registrierungsseite weiterreicht. */
export const INVITE_HEADER = "x-portal-invite";

/**
 * Sprache dieser Anfrage: 1. Benutzerprofil (angemeldet) · 2. Cookie · 3. Sprache der Einladung
 * (nur auf der Registrierungsseite) · 4. Montenegrinisch.
 */
export const resolveLang = cache(async (): Promise<Lang> => {
  const user = await getSessionUser();
  if (user) return user.language;
  const fromCookie = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(fromCookie)) return fromCookie;
  const inviteToken = (await headers()).get(INVITE_HEADER);
  if (inviteToken) {
    const check = await invitationForRequest(inviteToken);
    if (check.ok) return check.invitation.customer.language;
  }
  return DEFAULT_LANG;
});
