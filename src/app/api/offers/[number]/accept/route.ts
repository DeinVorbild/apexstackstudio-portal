import { apiJson, apiRoute } from "@/server/api";
import { notFound, panelWithFeature } from "@/server/api-write";
import { isDocumentNumber } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/offers/<nummer>/accept
 * Nimmt ein Angebot an. 409 = es ist nicht mehr offen (schon angenommen, abgelehnt oder
 * abgelaufen) – die Seite lädt dann die Liste neu und erklärt es. Fremde Nummer: 404.
 * `invoiceNumber` ist in der Regel null: Die Rechnung entsteht erst, wenn ApexStack sie im Control
 * Center bestätigt hat. Erstellt das Control Center sie doch schon bei der Annahme (Einstellung
 * „automatisch“), steht hier ihre Nummer.
 */
export function POST(request: Request, context: { params: Promise<{ number: string }> }) {
  return apiRoute({ auth: true }, async (_request, session) => {
    const { number } = await context.params;
    if (!isDocumentNumber(number)) return notFound();
    const panel = await panelWithFeature(session, (f) => f.offers);
    if (!panel) return notFound();
    const offer = await panel.acceptOffer(number);
    return apiJson({
      number: offer.number,
      status: offer.status,
      acceptedAt: offer.acceptedAt,
      acceptedBy: offer.acceptedBy,
      invoiceNumber: offer.invoiceNumber ?? null,
    });
  })(request);
}
