import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ProjectStage } from "@/server/cc/types";
import styles from "./read.module.css";

/** Schritte in fester Reihenfolge; „pausiert“ ist kein Schritt, sondern ein Zustand. */
export const STAGE_STEPS: readonly Exclude<ProjectStage, "paused">[] = ["planning", "development", "live"];

export function stepNumber(stage: ProjectStage): number | null {
  return stage === "paused" ? null : STAGE_STEPS.indexOf(stage) + 1;
}

/**
 * Stand in Schritten wie im Entwurf auf der Website: erledigt = dunkler Kreis mit Haken,
 * aktuell = oranger Kreis, offen = heller Kreis. Der Text sagt dasselbe (für Vorleseprogramme
 * steht hinter jedem Schritt „erledigt“, „aktuell“ oder „offen“).
 */
export async function Steps({ stage }: { stage: Exclude<ProjectStage, "paused"> }) {
  const t = await getTranslations("project");
  const r = await getTranslations("readCommon.steps");
  const current = STAGE_STEPS.indexOf(stage);
  return (
    <ol className={styles.steps} aria-label={t("stageLabel")}>
      {STAGE_STEPS.map((step, i) => {
        const state = i < current ? "done" : i === current ? "now" : "open";
        return (
          <li key={step} className={styles.step} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <span className={styles.stepNode} aria-hidden="true">
              {state === "done" ? <Check strokeWidth={2.75} /> : null}
            </span>
            <span className={styles.stepLabel}>
              {t(`stage.${step}`)}
              <span className="sr-only">, {r(state)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
