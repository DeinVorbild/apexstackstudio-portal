import { apiJson, apiRoute } from "@/server/api";
import {
  idempotencyKey,
  invalid,
  notFound,
  panelWithFeature,
  publicMessage,
  readJsonObject,
} from "@/server/api-write";
import {
  CHAT_ATTACHMENTS_MAX,
  CHAT_PAGE_SIZE,
  CHAT_TEXT_MAX,
  isChatId,
  isId,
  normalizeChatText,
} from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * GET  /api/chat/messages?before=<id>   ältere Nachrichten (neueste zuerst), je 50
 * POST /api/chat/messages               Nachricht senden: { text, fileIds? } + Kopfzeile Idempotency-Key
 *
 * Ein Gespräch je Kunde – welches, ergibt sich allein aus der Sitzung.
 */
export const GET = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.chat);
  if (!panel) return notFound();
  const before = new URL(request.url).searchParams.get("before");
  if (before !== null && !isChatId(before)) return invalid({ before: "format" });
  const page = await panel.getChat(before ?? undefined, CHAT_PAGE_SIZE);
  return apiJson({ items: page.items.map(publicMessage), hasMore: page.hasMore });
});

export const POST = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.chat);
  if (!panel) return notFound();

  const key = idempotencyKey(request);
  if (key === null) return invalid({ idempotencyKey: "format" });

  const body = await readJsonObject(request);
  if (!body) return invalid();
  if (typeof body.text !== "string") return invalid({ text: "required" });
  const text = normalizeChatText(body.text);
  if (text.length > CHAT_TEXT_MAX) return invalid({ text: "too_long" });

  const rawIds = body.fileIds === undefined ? [] : body.fileIds;
  if (!Array.isArray(rawIds) || !rawIds.every(isId)) return invalid({ fileIds: "format" });
  const fileIds = [...new Set(rawIds)];
  if (fileIds.length > CHAT_ATTACHMENTS_MAX) return invalid({ fileIds: "too_many" });
  if (text.length === 0 && fileIds.length === 0) return invalid({ text: "required" });

  // Fremde oder unbekannte Datei-Kennungen lehnt die Datenschicht ab (400) – sie sucht nur unter
  // den Dateien dieses Kunden.
  const message = await panel.sendChatMessage(text, fileIds, key);
  return apiJson(publicMessage(message), 201);
});
