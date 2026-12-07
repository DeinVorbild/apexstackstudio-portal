import { reportPdfResponse } from "@/components/panel/read/report-pdf";
import { apiError, apiRoute } from "@/server/api";
import { notFound, panelWithFeature } from "@/server/api-write";

export const dynamic = "force-dynamic";

/**
 * Monatsbericht als PDF: `GET /api/reports/2026-10/pdf?lang=me|en|de`
 *
 * Nur mit gültiger Sitzung und nur für Kunden mit dem Bereich „Izvještaji“ (sonst 404 – wie die
 * Seite). Das Panel holt das PDF auf dem Server mit dem Kundenschlüssel des angemeldeten Kontos und
 * reicht es durch – der Browser sieht nie eine Adresse des Control Centers, und es gibt keinen
 * Parameter „Kunde“. Ein Monat, den dieser Kunde nicht hat, ist „nicht gefunden“.
 */
export async function GET(request: Request, context: { params: Promise<{ month: string }> }) {
  const { month } = await context.params;
  return apiRoute({ auth: true }, async (req, session) => {
    const panel = await panelWithFeature(session, (f) => f.reports);
    if (!panel) return notFound();
    const lang = new URL(req.url).searchParams.get("lang");
    const reply = await reportPdfResponse(panel, month, lang, session.user.language);
    if (reply instanceof Response) return reply.status === 503 ? apiError(503, "unavailable") : reply;
    return apiError(400, "invalid", { fields: { [reply.invalid]: "format" } });
  })(request);
}
