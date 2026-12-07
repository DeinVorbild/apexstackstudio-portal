import { apiRoute } from "@/server/api";
import { logout } from "@/server/auth";
import { clearSessionCookie, getSessionUser } from "@/server/request";

export const dynamic = "force-dynamic";

/**
 * Abmelden für Aufrufe aus dem Browser (das Formular im Benutzer-Menü nutzt die Server-Aktion).
 * Schreibender Aufruf: `apiRoute` lässt ihn nur mit passender Herkunft zu.
 */
export const POST = apiRoute({ auth: false }, async () => {
  const user = await getSessionUser();
  const token = await clearSessionCookie();
  logout(token, user?.id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
