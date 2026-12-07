import { apiJson, apiRoute } from "@/server/api";
import { idempotencyKey, invalid, notFound, panelWithFeature, publicRequest, readJsonObject } from "@/server/api-write";
import { TICKET_MESSAGE_MAX, TICKET_MESSAGE_MIN, isRequestId, normalizeChatText } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/requests/<id>/messages   { text } + Kopfzeile Idempotency-Key
 * Gespräch zur Anfrage (Fassung 12): legt eine Kunden-Antwort in den Faden (1–2000 Zeichen).
 * 201 mit der Anfrage samt Gespräch. 409 = die Anfrage ist abgeschlossen (die Seite lädt dann neu).
 * Fremde Kennung: 404.
 */
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { id } = await context.params;
    if (!isRequestId(id)) return notFound();
    const panel = await panelWithFeature(session, (f) => f.requests === true);
    if (!panel) return notFound();

    const key = idempotencyKey(req);
    if (key === null) return invalid({ idempotencyKey: "format" });

    const body = await readJsonObject(req, 16 * 1024);
    if (!body) return invalid();
    if (typeof body.text !== "string") return invalid({ text: "too_short" });
    const text = normalizeChatText(body.text);
    if (text.length < TICKET_MESSAGE_MIN) return invalid({ text: "too_short" });
    if (text.length > TICKET_MESSAGE_MAX) return invalid({ text: "too_long" });

    return apiJson(publicRequest(await panel.sendRequestMessage(id, text, key)), 201);
  })(request);
}
