import { getTranslations } from "next-intl/server";
import { StepTrack } from "../StepTrack";
import type { RequestStep } from "./request-step";

export { requestStep } from "./request-step";

/**
 * Stand einer Anfrage als Schritte „Poslato → Ponuda → Prihvaćeno → Račun“ – bei einem Geschenk
 * „Poslato → Poklon → Prihvaćeno“, ohne Angebot kostenlos angenommen „Poslato → Prihvaćeno“.
 * Bei kostenlosen Anfragen folgt als letzter Schritt die Arbeit: „U radu“ bzw. „Završeno“
 * (Regeln: ./request-step.ts).
 */
export async function RequestSteps({ steps, current, finished, waiting }: RequestStep) {
  const t = await getTranslations("addons.list");
  return (
    <StepTrack
      label={t("stepsLabel")}
      steps={steps.map((step) => t(`step.${step}`))}
      current={current}
      finished={finished}
      waiting={waiting}
    />
  );
}
