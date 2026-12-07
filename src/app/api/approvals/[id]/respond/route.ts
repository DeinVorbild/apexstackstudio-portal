import { apiJson, apiRoute } from "@/server/api";
import { invalid, notFound, panelWithFeature, readJsonObject } from "@/server/api-write";
import { COMMENT_MAX, isId } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/approvals/<id>/respond   { decision: "approve" | "changes", comment? }
 * Freigabe erteilen oder Änderungen wünschen. Bei „changes“ ist der Kommentar Pflicht (höchstens
 * 2000 Zeichen). 409 = schon beantwortet. Fremde Kennung: 404.
 */
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { id } = await context.params;
    if (!isId(id)) return notFound();
    const panel = await panelWithFeature(session, (f) => f.approvals);
    if (!panel) return notFound();

    const body = await readJsonObject(req, 16 * 1024);
    if (!body) return invalid();
    const decision = body.decision;
    if (decision !== "approve" && decision !== "changes") return invalid({ decision: "unknown" });
    if (body.comment !== undefined && body.comment !== null && typeof body.comment !== "string") {
      return invalid({ comment: "format" });
    }
    const comment = typeof body.comment === "string" ? body.comment.replace(/\r\n?/g, "\n").trim() : "";
    if (comment.length > COMMENT_MAX) return invalid({ comment: "too_long" });
    if (decision === "changes" && comment.length === 0) return invalid({ comment: "required" });

    const approval = await panel.respondApproval(id, decision, comment.length ? comment : undefined);
    return apiJson({
      id: approval.id,
      status: approval.status,
      respondedAt: approval.respondedAt,
      respondedBy: approval.respondedBy,
      comment: approval.comment,
    });
  })(request);
}
