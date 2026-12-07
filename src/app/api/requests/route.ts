import { apiJson, apiRoute } from "@/server/api";
import { idempotencyKey, invalid, notFound, panelWithFeature, publicRequest, readJsonObject } from "@/server/api-write";
import {
  addonAllowed,
  isAddonCode,
  noteRequired,
  projectKind,
  type AddonCode,
} from "@/components/panel/write/addons/catalog";
import { addonTitle } from "@/components/panel/write/addons/titles";
import {
  REQUEST_FILES_MAX,
  REQUEST_ITEMS_MAX,
  REQUEST_NOTE_MAX,
  isId,
  normalizeChatText,
} from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/requests   { projectId, codes: string[], note?, fileIds? } + Kopfzeile Idempotency-Key
 * Legt eine Anfrage aus „Dodaci“ an (Zusätze und Änderungen). Antwort: 201 mit der Anfrage im Stand „sent“.
 *
 * Der Browser nennt nur Kennungen aus dem festen Katalog des Panels. Die Titel, die mit der Anfrage
 * an das Control Center gehen, setzt dieser Handler selbst – in der Sprache des angemeldeten
 * Benutzers. Das Projekt muss eines sein, das dieser Kunde im Panel sieht (sonst 404); fremde oder
 * unbekannte Dateien lehnt die Datenschicht ab (404).
 */
export const POST = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.requests === true);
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

  // Auswahl: 1 bis 8 Einträge aus dem Katalog, passend zur Art des Projekts
  const rawCodes: unknown = body.codes;
  if (!Array.isArray(rawCodes) || !rawCodes.every(isAddonCode)) return invalid({ items: "unknown" });
  const codes: AddonCode[] = [...new Set<AddonCode>(rawCodes)];
  if (codes.length === 0) return invalid({ items: "required" });
  if (codes.length > REQUEST_ITEMS_MAX) return invalid({ items: "too_many" });
  const kind = projectKind(project.type);
  if (!codes.every((code) => addonAllowed(code, kind))) return invalid({ items: "unknown" });

  // Beschreibung: höchstens 2000 Zeichen; Pflicht bei „Nešto drugo“, einer „Izmjena“ und einer neuen Funktion
  if (body.note !== undefined && body.note !== null && typeof body.note !== "string") return invalid({ note: "format" });
  const note = typeof body.note === "string" ? normalizeChatText(body.note) : "";
  if (note.length > REQUEST_NOTE_MAX) return invalid({ note: "too_long" });
  if (note.length === 0 && noteRequired(codes)) return invalid({ note: "required" });

  const rawIds = body.fileIds === undefined || body.fileIds === null ? [] : body.fileIds;
  if (!Array.isArray(rawIds) || !rawIds.every(isId)) return invalid({ fileIds: "format" });
  const fileIds = [...new Set(rawIds)];
  if (fileIds.length > REQUEST_FILES_MAX) return invalid({ fileIds: "too_many" });

  const items = codes.map((code) => ({ code, title: addonTitle(code, session.user.language) }));
  const created = await panel.createRequest({ projectId: project.id, items, note: note.length ? note : null, fileIds }, key);
  return apiJson(publicRequest(created), 201);
});
