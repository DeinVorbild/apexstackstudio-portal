import type { ComponentProps } from "react";
import NextLink from "next/link";

/**
 * Link innerhalb des Panels – ohne Vorabladen.
 *
 * Next lädt sonst jede sichtbare Seite im Hintergrund vor. Hier bringt das nichts (jede Seite hängt
 * an der Sitzung und wird frisch gerechnet), kostet aber je Seitenaufruf rund zehn zusätzliche
 * Anfragen an den Server – und abgebrochene Vorab-Abrufe füllen in Safari die Konsole mit Fehlern.
 */
export function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
