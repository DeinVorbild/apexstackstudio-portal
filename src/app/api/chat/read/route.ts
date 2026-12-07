import { apiRoute } from "@/server/api";
import { invalid, notFound, panelWithFeature, readJsonObject } from "@/server/api-write";
import { isChatId } from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/**
 * POST /api/chat/read   { upTo }
 * Markiert Nachrichten von ApexStack bis einschließlich `upTo` als gelesen (nie zurück).
 */
export const POST = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.chat);
  if (!panel) return notFound();
  const body = await readJsonObject(request, 1024);
  if (!body || !isChatId(body.upTo)) return invalid({ upTo: "format" });
  await panel.markChatRead(body.upTo);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
