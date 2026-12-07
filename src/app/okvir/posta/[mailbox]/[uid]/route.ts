import { apiRoute } from "@/server/api";
import { notFound } from "@/server/api-write";
import { isMailboxId, isMailFolder, mailPanel, parseUid } from "@/server/mail-api";
import { mailFrameDocument, mailFrameError, mailFrameHeaders } from "@/server/mail-frame";

export const dynamic = "force-dynamic";

/**
 * GET /okvir/posta/<postfach>/<uid>?folder=INBOX&images=1
 *
 * Der Inhalt einer Mail als eigenes, abgeschottetes Dokument für den Rahmen in „E-pošta“:
 * - Das Control Center hat das HTML schon bereinigt (keine Skripte, Formulare, Ereignis-Attribute).
 * - Zusätzlich verbietet die Content-Security-Policy hier jedes Skript, jedes Nachladen außer
 *   eingebetteten Bildern (und externen Bildern nur, wenn der Kunde sie zulässt) und jedes Formular.
 * - Der Rahmen läuft in einer Sandbox ohne Skripte; Links öffnen in einem neuen Fenster.
 * Liegt bewusst außerhalb von /api: dort verbieten die festen Kopfzeilen jedes Einbetten.
 */
export async function GET(request: Request, context: { params: Promise<{ mailbox: string; uid: string }> }) {
  const params = new URL(request.url).searchParams;
  const images = params.get("images") === "1";
  const response = await apiRoute({ auth: true }, async (_request, session) => {
    const { mailbox, uid: rawUid } = await context.params;
    const uid = parseUid(rawUid);
    const folder = params.get("folder") ?? "INBOX";
    if (!isMailboxId(mailbox) || uid === null || !isMailFolder(folder)) return notFound();
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    const m = await panel.getMailMessage(mailbox, folder, uid, images);
    return new Response(mailFrameDocument(m), { status: 200, headers: mailFrameHeaders(images) });
  })(request);
  // Fehler nicht als JSON in den Rahmen schreiben – die Seite zeigt ihre eigene Meldung
  return response.ok ? response : mailFrameError(response.status);
}
