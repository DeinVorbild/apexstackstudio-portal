import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { WorkState } from "./request-step";
import styles from "./WorkState.module.css";

export { workState } from "./request-step";

/**
 * Arbeitsstand einer angenommenen Anfrage, wie ApexStack ihn im Control Center setzt:
 * „U radu“ mit Bewegung (pulsierender Punkt, laufender Balken) – „Završeno“ ruhig, mit Haken.
 * Der Text sagt dasselbe; die Bewegung ist nur Schmuck (Regeln: ./request-step.ts).
 */
export async function WorkBanner({ state }: { state: WorkState }) {
  const t = await getTranslations("addons.list.work");
  return (
    <div className={styles.banner} data-work={state}>
      <span className={styles.mark} aria-hidden="true">
        {state === "done" ? <Check strokeWidth={2.75} /> : null}
      </span>
      <div className="min-w-0">
        <p className={styles.title}>{t(`${state}.title`)}</p>
        <p className={styles.text}>{t(`${state}.text`)}</p>
      </div>
      {state === "in_progress" ? <span className={styles.bar} aria-hidden="true" /> : null}
    </div>
  );
}

/** Abzeichen oben in der Karte: „U radu“ mit pulsierendem Punkt bzw. „Završeno“ mit Haken. */
export async function WorkChip({ state }: { state: WorkState }) {
  const t = await getTranslations("addons.list.work");
  return (
    <span className="site-chip" data-tone={state === "done" ? "dark" : "accent"} data-work-chip={state}>
      {state === "done" ? (
        <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.75} />
      ) : (
        <span className={styles.chipDot} aria-hidden="true" />
      )}
      {t(`${state}.chip`)}
    </span>
  );
}
