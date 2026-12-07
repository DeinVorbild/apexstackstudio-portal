import { apiRoute } from "@/server/api";
import { invalid, notFound, readJsonObject } from "@/server/api-write";
import { isMailboxId, isMailFolder, mailPanel, parseUids } from "@/server/mail-api";

export const dynamic = "force-dynamic";

/** POST /api/mail/<postfach>/move  { folder, uids, to } – verschieben; to = „trash“ heißt löschen (in den Papierkorb) */
export function POST(request: Request, context: { params: Promise<{ mailbox: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { mailbox } = await context.params;
    if (!isMailboxId(mailbox)) return notFound();
    const body = await readJsonObject(req);
    if (!body) return invalid();
    if (!isMailFolder(body.folder)) return invalid({ folder: "format" });
    if (!isMailFolder(body.to)) return invalid({ to: "format" });
    const uids = parseUids(body.uids);
    if (!uids) return invalid({ uids: "format" });
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    await panel.moveMail(mailbox, body.folder, uids, body.to);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  })(request);
}
