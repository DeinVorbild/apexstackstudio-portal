/**
 * Sitzungs-Cookie. Diese Datei läuft auch in der Middleware (Edge) – deshalb ohne Node-Module.
 *
 * - httpOnly, sameSite=lax, Pfad „/“, 30 Tage
 * - secure überall außer auf localhost (Safari nimmt dort keine Secure-Cookies über http an)
 * - mit secure trägt der Name das Präfix „__Host-“: So kann keine andere Unterseite von
 *   apexstackstudio.com dem Browser ein Sitzungs-Cookie für das Panel unterschieben.
 */

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const NAME_LOCAL = "apex_portal_session";
const NAME_SECURE = "__Host-apex_portal_session";

export function isLocalHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const name = host.trim().toLowerCase().replace(/:\d+$/, "");
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]" || name.endsWith(".localhost");
}

/**
 * Soll das Cookie „secure“ sein? Maßgeblich ist die eingestellte Adresse des Panels (PORTAL_ORIGIN);
 * ohne sie entscheidet der Host der Anfrage.
 */
export function cookieIsSecure(configuredOrigin: string | null, requestHost: string | null | undefined): boolean {
  if (configuredOrigin) {
    try {
      const url = new URL(configuredOrigin);
      return url.protocol === "https:";
    } catch {
      /* fällt auf den Host zurück */
    }
  }
  return !isLocalHost(requestHost);
}

export function sessionCookieName(secure: boolean): string {
  return secure ? NAME_SECURE : NAME_LOCAL;
}

export const SESSION_COOKIE_NAMES = [NAME_LOCAL, NAME_SECURE] as const;

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

/** Form eines Sitzungs-Tokens: 32 zufällige Byte als base64url (43 Zeichen). */
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
