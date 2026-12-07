import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { panelFor } from "./cc/client";
import type { PortalMe } from "./cc/types";
import { load, type Loaded } from "./load";
import { requireUser } from "./request";
import type { SessionUser } from "./session";
import { sectionById, sectionsFor, type NavId, type NavSection } from "@/lib/nav";

/**
 * Einstieg für jede Seite hinter der Anmeldung: Benutzer, an ihn gebundene Datenschicht und
 * `/me` (je Anfrage nur einmal geladen – Rahmen und Seite teilen sich das Ergebnis).
 */
export const panelContext = cache(async () => {
  const user: SessionUser = await requireUser();
  const panel = panelFor(user);
  const me: Loaded<PortalMe> = await load(() => panel.getMe());
  const sections: NavSection[] = sectionsFor(me.ok ? me.data.features : null);
  return { user, panel, me, sections };
});

/**
 * Für die Seite eines Bereichs: Gibt es den Bereich für diesen Kunden nicht (features), ist die
 * Seite schlicht nicht vorhanden. Sind die Daten gerade nicht erreichbar, bleibt die Seite stehen.
 */
export async function requireSection(id: NavId) {
  const context = await panelContext();
  const section = sectionById(id);
  if (context.me.ok && !section.enabled(context.me.data.features)) notFound();
  return { ...context, section };
}
