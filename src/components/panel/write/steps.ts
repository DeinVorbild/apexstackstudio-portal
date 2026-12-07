/** Regel, nach der eine Schrittfolge (StepTrack) gezeichnet wird – reine Rechnung, ohne Oberfläche. */
export interface StepPosition {
  /** Index des Schritts, um den es gerade geht */
  current: number;
  /** alles erledigt (dann gibt es keinen aktuellen Schritt mehr) */
  finished: boolean;
  /** der Schritt bei `current` hat noch nicht begonnen: alle davor sind erledigt, er selbst ist noch offen */
  waiting?: boolean;
}

/** erledigt = dunkler Kreis mit Haken · aktuell = oranger Kreis · offen = heller Kreis */
export function stepState(index: number, step: StepPosition): "done" | "now" | "open" {
  if (step.finished || index < step.current) return "done";
  return index === step.current && !step.waiting ? "now" : "open";
}
