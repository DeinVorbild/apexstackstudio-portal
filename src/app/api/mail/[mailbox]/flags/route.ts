import { apiRoute } from "@/server/api";
import { invalid, notFound, readJsonObject } from "@/server/api-write";
import { isMailboxId, isMailFolder, mailPanel, parseUids } from "@/server/mail-api";

export const dynamic = "force-dynamic";

/** POST /api/mail/<postfach>/flags  { folder, uids, seen?, flagged? } – gelesen/ungelesen, markieren */
export function POST(request: Request, context: { params: Promise<{ mailbox: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { mailbox } = await context.params;
    if (!isMailboxId(mailbox)) return notFound();
    const body = await readJsonObject(req);
    if (!body) return invalid();
    if (!isMailFolder(body.folder)) return invalid({ folder: "format" });
    const uids = parseUids(body.uids);
    if (!uids) return invalid({ uids: "format" });
    const flags: { seen?: boolean; flagged?: boolean } = {};
    if (typeof body.seen === "boolean") flags.seen = body.seen;
    if (typeof body.flagged === "boolean") flags.flagged = body.flagged;
    if (flags.seen === undefined && flags.flagged === undefined) return invalid({ flags: "required" });
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    await panel.setMailFlags(mailbox, body.folder, uids, flags);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  })(request);
}
