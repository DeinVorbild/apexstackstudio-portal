import { apiJson, apiRoute } from "@/server/api";
import { invalid, notFound, panelWithFeature } from "@/server/api-write";
import { isChatId } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * GET /api/chat/unread?after=<id>
 * Nur die Zahl der ungelesenen Nachrichten – für die Marke in der Navigation (etwa alle 60 s).
 * Bewusst ohne Nachrichtentexte. `lastId` gibt der Browser beim nächsten Mal als `after` mit,
 * damit das Control Center nichts doppelt heraussuchen muss.
 */
export const GET = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.chat);
  if (!panel) return notFound();
  const after = new URL(request.url).searchParams.get("after");
  if (after !== null && !isChatId(after)) return invalid({ after: "format" });
  const updates = await panel.getChatUpdates(after);
  const newest = updates.items[updates.items.length - 1]?.id ?? after;
  return apiJson({ unread: Math.max(0, Math.trunc(updates.unread)), lastId: newest });
});
