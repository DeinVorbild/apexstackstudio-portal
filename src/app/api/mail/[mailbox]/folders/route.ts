import { apiJson, apiRoute } from "@/server/api";
import { notFound } from "@/server/api-write";
import { isMailboxId, mailPanel } from "@/server/mail-api";

export const dynamic = "force-dynamic";

/** GET /api/mail/<postfach>/folders – Ordner des Postfachs mit Anzahl und Ungelesen */
export function GET(request: Request, context: { params: Promise<{ mailbox: string }> }) {
  return apiRoute({ auth: true }, async (_request, session) => {
    const { mailbox } = await context.params;
    if (!isMailboxId(mailbox)) return notFound();
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    return apiJson(await panel.getMailFolders(mailbox));
  })(request);
}
