import { apiJson, apiRoute } from "@/server/api";
import { notFound, panelWithFeature, publicRequest } from "@/server/api-write";
import { isRequestId } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/requests/<id>/withdraw
 * Zieht eine Anfrage aus „Dodaci“ zurück (Stand „closed“). 409 = sie ist nicht mehr im Stand
 * „sent“ (Angebot liegt schon vor, abgelehnt, schon zurückgezogen) – die Seite lädt dann die
 * Liste neu und erklärt es. Fremde Kennung: 404.
 */
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return apiRoute({ auth: true }, async (_request, session) => {
    const { id } = await context.params;
    if (!isRequestId(id)) return notFound();
    const panel = await panelWithFeature(session, (f) => f.requests === true);
    if (!panel) return notFound();
    return apiJson(publicRequest(await panel.withdrawRequest(id)));
  })(request);
}
