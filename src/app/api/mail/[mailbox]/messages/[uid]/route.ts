import { apiJson, apiRoute } from "@/server/api";
import { invalid, notFound } from "@/server/api-write";
import { isMailboxId, isMailFolder, mailPanel, parseUid } from "@/server/mail-api";

export const dynamic = "force-dynamic";

/**
 * GET /api/mail/<postfach>/messages/<uid>?folder=INBOX&images=1
 * Kopf, Text und Anhänge einer Mail (öffnen = gelesen). Das HTML zeigt die Seite nicht selbst an,
 * sondern in einem abgeschotteten Rahmen unter /okvir/posta/… – hier nur, ob es eines gibt.
 */
export function GET(request: Request, context: { params: Promise<{ mailbox: string; uid: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { mailbox, uid: rawUid } = await context.params;
    const uid = parseUid(rawUid);
    if (!isMailboxId(mailbox) || uid === null) return notFound();
    const params = new URL(req.url).searchParams;
    const folder = params.get("folder") ?? "INBOX";
    if (!isMailFolder(folder)) return invalid({ folder: "format" });
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    const m = await panel.getMailMessage(mailbox, folder, uid, params.get("images") === "1");
    return apiJson({
      uid: m.uid,
      folder: m.folder,
      subject: m.subject,
      from: m.from,
      to: m.to,
      cc: m.cc,
      replyTo: m.replyTo,
      date: m.date,
      messageId: m.messageId,
      seen: m.seen,
      flagged: m.flagged,
      hasHtml: m.html !== null && m.html.trim() !== "",
      text: m.text,
      hasRemoteImages: m.hasRemoteImages,
      attachments: m.attachments.filter((a) => !a.inline),
    });
  })(request);
}
