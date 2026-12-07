import { apiJson, apiRoute } from "@/server/api";
import { invalid, notFound } from "@/server/api-write";
import { isMailboxId, isMailFolder, mailPanel } from "@/server/mail-api";
import { MAIL_PAGE_SIZE } from "@/components/panel/mail/rules";

export const dynamic = "force-dynamic";

/** GET /api/mail/<postfach>/messages?folder=INBOX&page=1&q=… – neueste zuerst, je 50 */
export function GET(request: Request, context: { params: Promise<{ mailbox: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { mailbox } = await context.params;
    if (!isMailboxId(mailbox)) return notFound();
    const params = new URL(req.url).searchParams;
    const folder = params.get("folder") ?? "INBOX";
    if (!isMailFolder(folder)) return invalid({ folder: "format" });
    const rawPage = params.get("page") ?? "1";
    if (!/^\d{1,5}$/.test(rawPage) || Number(rawPage) < 1) return invalid({ page: "format" });
    const search = (params.get("q") ?? "").trim();
    if (search.length > 200) return invalid({ q: "too_long" });
    const panel = await mailPanel(session);
    if (!panel) return notFound();
    const list = await panel.getMailMessages(mailbox, {
      folder,
      page: Number(rawPage),
      pageSize: MAIL_PAGE_SIZE,
      ...(search ? { search } : {}),
    });
    return apiJson(list);
  })(request);
}
