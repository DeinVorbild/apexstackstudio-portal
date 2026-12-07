import { apiJson, apiRoute } from "@/server/api";
import { panelFor } from "@/server/cc/client";

export const dynamic = "force-dynamic";

/**
 * Wer ist angemeldet, und welche Bereiche gibt es? Für Bausteine im Browser (ab Etappe 2/3).
 * Gibt nur aus, was die Oberfläche zeigen darf – nie den Kundenschlüssel, nie das Sitzungs-Token.
 */
export const GET = apiRoute({ auth: true }, async (_request, session) => {
  const me = await panelFor(session.user).getMe();
  return apiJson({
    user: { name: session.user.name, email: session.user.email, language: session.user.language },
    customer: { number: me.customer.number, name: me.customer.name },
    features: me.features,
  });
});
