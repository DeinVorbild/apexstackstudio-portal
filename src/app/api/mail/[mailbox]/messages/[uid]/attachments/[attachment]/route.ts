import { apiRoute } from "@/server/api";
import { attachment, notFound } from "@/server/api-write";
import { isMailboxId, isMailFolder, mailPanel, parseUid } from "@/server/mail-api";

export const dynamic = "force-dynamic";

/**
 * GET /api/mail/<postfach>/messages/<uid>/attachments/<nr>?folder=INBOX
 * Anhang einer Mail – immer als Download, Typ nur aus der Liste sicherer Typen (sonst Datenstrom).
 */
export function GET(
  request: Request,
  context: { params: Promise<{ mailbox: string; uid: string; attachment: string }> },
) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { mailbox, uid: rawUid, attachment: id } = await context.params;
    const uid = parseUid(rawUid);
    if (!isMailboxId(mailbox) || uid === null || !/^\d{1,4}$/.test(id)) return notFound();
    const folder = new URL(req.url).searchParams.get("folder") ?? "INBOX";
    if (!isMailFolder(folder)) return notFound();
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    return attachment(await panel.downloadMailAttachment(mailbox, folder, uid, id));
  })(request);
}
