import { apiRoute } from "@/server/api";
import { attachment, notFound, panelWithFeature } from "@/server/api-write";
import { isDocumentNumber } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/** GET /api/invoices/<nummer>/pdf – Rechnung des angemeldeten Kunden als PDF (Anhang). Fremde Nummer: 404. */
export function GET(request: Request, context: { params: Promise<{ number: string }> }) {
  return apiRoute({ auth: true }, async (_request, session) => {
    const { number } = await context.params;
    if (!isDocumentNumber(number)) return notFound();
    const panel = await panelWithFeature(session, (f) => f.invoices);
    if (!panel) return notFound();
    return attachment(await panel.getInvoicePdf(number), { forceType: "application/pdf" });
  })(request);
}
