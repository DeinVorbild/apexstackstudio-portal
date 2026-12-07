import { apiJson, apiRoute } from "@/server/api";
import { idempotencyKey, invalid, notFound, panelWithFeature, publicIssue, readJsonObject } from "@/server/api-write";
import {
  ISSUE_FILES_MAX,
  ISSUE_TEXT_MAX,
  ISSUE_TEXT_MIN,
  ISSUE_TITLE_MAX,
  ISSUE_TITLE_MIN,
  ISSUE_WHERE_MAX,
  isId,
  isIssueSeverity,
  normalizeChatText,
  normalizeLine,
} from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/issues   { projectId, title, description, where?, severity, fileIds? } + Kopfzeile Idempotency-Key
 * Meldet einen Fehler („Prijava greške“). Antwort: 201 mit der Meldung im Stand „reported“.
 *
 * Das Projekt muss eines sein, das dieser Kunde im Panel sieht (sonst 404); fremde oder unbekannte
 * Dateien lehnt die Datenschicht ab (404). Titel, Beschreibung und „wo“ sind reiner Text.
 */
export const POST = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.issues === true);
  if (!panel) return notFound();

  const key = idempotencyKey(request);
  if (key === null) return invalid({ idempotencyKey: "format" });

  const body = await readJsonObject(request, 32 * 1024);
  if (!body) return invalid();

  // Projekt: nur eines, das dieser Kunde im Panel sieht (aus /me – nie ungeprüft vom Browser)
  if (!isId(body.projectId)) return invalid({ projectId: "format" });
  const me = await panel.getMe();
  const project = me.projects.find((p) => p.id === body.projectId);
  if (!project) return notFound();

  if (typeof body.title !== "string") return invalid({ title: "too_short" });
  const title = normalizeLine(body.title);
  if (title.length < ISSUE_TITLE_MIN) return invalid({ title: "too_short" });
  if (title.length > ISSUE_TITLE_MAX) return invalid({ title: "too_long" });

  if (typeof body.description !== "string") return invalid({ description: "too_short" });
  const description = normalizeChatText(body.description);
  if (description.length < ISSUE_TEXT_MIN) return invalid({ description: "too_short" });
  if (description.length > ISSUE_TEXT_MAX) return invalid({ description: "too_long" });

  if (body.where !== undefined && body.where !== null && typeof body.where !== "string") return invalid({ where: "format" });
  const where = typeof body.where === "string" ? normalizeLine(body.where) : "";
  if (where.length > ISSUE_WHERE_MAX) return invalid({ where: "too_long" });

  if (!isIssueSeverity(body.severity)) return invalid({ severity: "unknown" });

  const rawIds = body.fileIds === undefined || body.fileIds === null ? [] : body.fileIds;
  if (!Array.isArray(rawIds) || !rawIds.every(isId)) return invalid({ fileIds: "format" });
  const fileIds = [...new Set(rawIds)];
  if (fileIds.length > ISSUE_FILES_MAX) return invalid({ fileIds: "too_many" });

  const created = await panel.createIssue(
    { projectId: project.id, title, description, where: where.length ? where : null, severity: body.severity, fileIds },
    key,
  );
  return apiJson(publicIssue(created), 201);
});
