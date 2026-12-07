/** Weg einer Anfrage aus „Dodaci“ in Schritten – reine Rechnung, ohne Oberfläche. */
export const REQUEST_STEPS = ["sent", "offer", "accepted", "invoice"] as const;
/** Geschenk („Poklon“): Das Angebot kostet nichts, eine Rechnung kommt nie – der Schritt „Račun“ fehlt. */
export const GIFT_STEPS = ["sent", "gift", "accepted"] as const;
/** Von ApexStack ohne Angebot kostenlos angenommen: nur gesendet → angenommen. */
export const FREE_STEPS = ["sent", "accepted"] as const;

/**
 * Letzter Schritt einer kostenlosen Anfrage, sobald das Control Center einen Arbeitsstand liefert:
 * Statt „Račun“ (es kommt ja keine Rechnung) steht dort die Arbeit – „working“ = in Arbeit (der
 * aktuelle Schritt), „done“ = fertig bzw. noch nicht begonnen (dann offen).
 */
export type WorkStepName = "working" | "done";

export type RequestStepName = (typeof REQUEST_STEPS)[number] | (typeof GIFT_STEPS)[number] | WorkStepName;

export interface RequestStep {
  /** die Schritte dieser Anfrage in ihrer Reihenfolge */
  steps: readonly RequestStepName[];
  /** Index des Schritts, um den es gerade geht */
  current: number;
  /** alles erledigt */
  finished: boolean;
  /** der Schritt bei `current` steht noch aus (Rechnung nach der Annahme: ApexStack bestätigt sie erst) */
  waiting: boolean;
}

/**
 * Wo eine Anfrage steht: gesendet → Schritt 1 ist der aktuelle, Angebot liegt vor → Schritt 2.
 * Angenommen: Die Schritte 1 bis 3 sind erledigt; die Rechnung (Schritt 4) kommt erst, wenn
 * ApexStack sie bestätigt hat – bis dahin ist sie offen, danach ist alles erledigt.
 *
 * Kostenlos (`gift`): Ein Geschenk-Angebot nimmt der Kunde an wie jedes andere – ohne Rechnung.
 * Hat ApexStack die Anfrage ohne Angebot kostenlos angenommen (`hasOffer` false), gibt es nur
 * „gesendet → angenommen“. Weil keine Rechnung kommt, ist der letzte Schritt hier die Arbeit
 * (`work`, der Arbeitsstand aus dem Control Center): noch nicht begonnen → „Završeno“ ist offen,
 * in Arbeit → der Schritt heißt „U radu“ und ist der aktuelle, fertig → alles erledigt. Liefert das
 * Control Center keinen Arbeitsstand, endet der Weg wie bisher bei „angenommen“.
 *
 * Abgelehnte und zurückgezogene Anfragen haben keinen Weg mehr (null).
 */
export function requestStep(
  status: string,
  hasInvoice: boolean,
  gift = false,
  hasOffer = true,
  work: string | null = null,
): RequestStep | null {
  if (status === "sent") return { steps: REQUEST_STEPS, current: 0, finished: false, waiting: false };
  if (status === "offered") {
    return { steps: gift ? GIFT_STEPS : REQUEST_STEPS, current: 1, finished: false, waiting: false };
  }
  if (status === "accepted") {
    if (gift) {
      const base: readonly RequestStepName[] = hasOffer ? GIFT_STEPS : FREE_STEPS;
      if (work !== "open" && work !== "in_progress" && work !== "done") {
        return { steps: base, current: base.length - 1, finished: true, waiting: false };
      }
      const steps: readonly RequestStepName[] = [...base, work === "in_progress" ? "working" : "done"];
      const last = steps.length - 1;
      if (work === "done") return { steps, current: last, finished: true, waiting: false };
      return { steps, current: last, finished: false, waiting: work === "open" };
    }
    return hasInvoice
      ? { steps: REQUEST_STEPS, current: 3, finished: true, waiting: false }
      : { steps: REQUEST_STEPS, current: 3, finished: false, waiting: true };
  }
  return null;
}

/** Arbeitsstand, den der Kunde eigens sieht: in Arbeit oder fertig. */
export type WorkState = "in_progress" | "done";

/**
 * Was der Kunde zum Arbeitsstand sieht: Nur eine angenommene Anfrage hat einen. „open“ (angenommen,
 * noch nicht begonnen) zeigt nichts Eigenes – die Karte sagt dann wie bisher „angenommen“. Ein
 * unbekannter oder fehlender Wert ebenso.
 */
export function workState(status: string, work: string | null | undefined): WorkState | null {
  if (status !== "accepted") return null;
  return work === "in_progress" || work === "done" ? work : null;
}
