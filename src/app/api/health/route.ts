import { apiJson, apiRoute } from "@/server/api";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** Lebenszeichen für Überwachung und Docker. Sagt nur, ob das Panel und seine Datenbank antworten. */
export const GET = apiRoute({ auth: false }, () => {
  db().prepare("SELECT 1").get();
  return apiJson({ ok: true });
});
