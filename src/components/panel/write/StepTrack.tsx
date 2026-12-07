import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import styles from "@/components/panel/read/read.module.css";
import { stepState } from "./steps";

/**
 * Stand in Schritten – dieselbe Darstellung wie der Stand eines Projekts: erledigt = dunkler Kreis
 * mit Haken, aktuell = oranger Kreis, offen = heller Kreis. Der Text sagt dasselbe für
 * Vorleseprogramme. Für die Anfragen in „Dodaci“ und die Meldungen in „Prijava greške“.
 */
export async function StepTrack({
  label,
  steps,
  current,
  finished,
  waiting = false,
}: {
  /** Name der Schrittfolge für Vorleseprogramme */
  label: string;
  /** Namen der Schritte in ihrer Reihenfolge */
  steps: string[];
  /** Index des aktuellen Schritts */
  current: number;
  /** alles erledigt (dann gibt es keinen aktuellen Schritt mehr) */
  finished: boolean;
  /** der Schritt bei `current` hat noch nicht begonnen: alle davor sind erledigt, er selbst ist noch offen */
  waiting?: boolean;
}) {
  const r = await getTranslations("readCommon.steps");
  return (
    <ol className={styles.steps} data-dense="" aria-label={label}>
      {steps.map((name, i) => {
        const state = stepState(i, { current, finished, waiting });
        return (
          <li key={name} className={styles.step} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <span className={styles.stepNode} aria-hidden="true">
              {state === "done" ? <Check strokeWidth={2.75} /> : null}
            </span>
            <span className={styles.stepLabel}>
              {name}
              <span className="sr-only">, {r(state)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
