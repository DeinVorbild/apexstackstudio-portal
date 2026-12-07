import { apiJson, apiRoute } from "@/server/api";
import { invalid, notFound, panelWithFeature, publicIssue, readJsonObject } from "@/server/api-write";
import { ISSUE_COMMENT_MAX, ISSUE_COMMENT_MIN, isIssueId, normalizeChatText } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/issues/<id>/reopen   { comment }
 * „Još ne radi“: öffnet eine Fehlermeldung wieder (Stand „reported“). Der Kommentar ist Pflicht
 * (5 bis 1000 Zeichen). 409 = die Meldung ist nicht im Stand „resolved“ oder „rejected“ – die Seite
 * lädt dann die Liste neu und erklärt es. Fremde Kennung: 404.
 */
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { id } = await context.params;
    if (!isIssueId(id)) return notFound();
    const panel = await panelWithFeature(session, (f) => f.issues === true);
    if (!panel) return notFound();

    const body = await readJsonObject(req, 16 * 1024);
    if (!body) return invalid();
    if (typeof body.comment !== "string") return invalid({ comment: "too_short" });
    const comment = normalizeChatText(body.comment);
    if (comment.length < ISSUE_COMMENT_MIN) return invalid({ comment: "too_short" });
    if (comment.length > ISSUE_COMMENT_MAX) return invalid({ comment: "too_long" });

    return apiJson(publicIssue(await panel.reopenIssue(id, comment)));
  })(request);
}
