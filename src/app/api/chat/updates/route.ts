import { apiJson, apiRoute } from "@/server/api";
import { invalid, notFound, panelWithFeature, publicMessage } from "@/server/api-write";
import { isChatId } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * GET /api/chat/updates?after=<id>
 * Neue Nachrichten nach `after` (älteste zuerst), dazu die Zahl der ungelesenen und der
 * Gelesen-Stand von ApexStack. Der offene Chat fragt das alle 5 s ab.
 */
export const GET = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.chat);
  if (!panel) return notFound();
  const after = new URL(request.url).searchParams.get("after");
  if (after !== null && !isChatId(after)) return invalid({ after: "format" });
  const updates = await panel.getChatUpdates(after);
  return apiJson({
    items: updates.items.map(publicMessage),
    unread: Math.max(0, Math.trunc(updates.unread)),
    readUpTo: updates.readUpTo,
  });
});
