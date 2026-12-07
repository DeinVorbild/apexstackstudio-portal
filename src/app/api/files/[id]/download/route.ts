import { apiRoute } from "@/server/api";
import { attachment, notFound } from "@/server/api-write";
import { panelFor } from "@/server/cc/client";
import { isId } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * GET /api/files/<id>/download
 * Reicht eine Datei des angemeldeten Kunden durch – immer als Anhang. Für eine fremde oder
 * unbekannte Kennung gibt es 404 (die Datenschicht sucht nur unter den Dateien dieses Kunden).
 * Gilt für den Bereich „Fajlovi“, für Anhänge im Chat und für Entwürfe einer Freigabe.
 */
export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return apiRoute({ auth: true }, async (_request, session) => {
    const { id } = await context.params;
    if (!isId(id)) return notFound();
    return attachment(await panelFor(session.user).downloadFile(id));
  })(request);
}
