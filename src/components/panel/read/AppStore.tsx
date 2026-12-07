import { Check, Star } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { intlLocale, type Lang } from "@/lib/langs";
import type { AppReview, AppStoreInfo, PortalApp } from "@/server/cc/types";
import { dateOf } from "./dates";
import { countryName, isUpdate, storeOf, storeStepIndex, storeSteps, storeTone } from "./sort";
import { Pill } from "./ui";
import styles from "./read.module.css";
import sorted from "./sorted.module.css";

type Platform = PortalApp["platform"];

/** Ein klarer Satz zum Stand im Store – ohne Fachwörter. */
export async function storeSentence(store: AppStoreInfo, platform: Platform, lang: Lang): Promise<string> {
  const t = await getTranslations("sorted.store.sentence");
  // Datum mitten im Satz: ohne den Schlusspunkt der montenegrinischen Schreibweise („14. nov 2026.“)
  const day = (ts: string) => dateOf(ts, lang).replace(/\.$/, "");
  const v = store.version ?? "none";
  const since = store.since ? day(store.since) : "none";
  switch (store.state) {
    case "development":
      return t("development");
    case "testing":
      return platform === "android" ? t("testingAndroid", { v }) : t("testing", { v });
    case "in_review":
      return t("in_review", { v, platform, since });
    case "approved":
      // Google Play: „approved“ heißt gestaffelte Veröffentlichung (oder angehalten), nicht Freigabe nach Prüfung
      if (platform === "android") return t("rolloutAndroid", { v });
      return store.releaseAt ? t("approved", { v, date: day(store.releaseAt) }) : t("approvedSoon", { v });
    case "rejected":
      return t("rejected", { platform });
    case "live":
      return t("live", {
        platform,
        v: store.liveVersion ?? store.version ?? "none",
        since: store.liveSince ? day(store.liveSince) : store.since ? day(store.since) : "none",
      });
    case "removed":
      return t("removed");
  }
}

/** Fünf Schritte zum Store, in der Optik der Projekt-Schritte. */
export async function StoreSteps({ store, platform, size = "md" }: { store: AppStoreInfo; platform: Platform; size?: "md" | "sm" }) {
  const t = await getTranslations("sorted.store");
  const r = await getTranslations("readCommon.steps");
  const steps = storeSteps(platform);
  const current = storeStepIndex(store.state, platform);
  const warn = store.state === "rejected" || store.state === "removed";
  return (
    <ol className={styles.steps} data-size={size} aria-label={t("stepsLabel")}>
      {steps.map((step, i) => {
        const state = i < current ? "done" : i === current ? (warn ? "warn" : step === "live" ? "done" : "now") : "open";
        const spoken = state === "warn" ? "now" : state;
        return (
          <li key={step} className={styles.step} data-state={state} aria-current={i === current ? "step" : undefined}>
            <span className={styles.stepNode} aria-hidden="true">
              {state === "done" ? <Check strokeWidth={2.75} /> : null}
            </span>
            <span className={styles.stepLabel}>
              {t(platform === "android" && step === "approved" ? "steps.rollout" : `steps.${step}`)}
              <span className="sr-only">, {r(spoken)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Kleiner Fortschritt für die Startseite: fünf Striche, der aktuelle orange. */
export function StoreMini({ store, platform, label }: { store: AppStoreInfo; platform: Platform; label: string }) {
  const steps = storeSteps(platform);
  const current = storeStepIndex(store.state, platform);
  const warn = store.state === "rejected" || store.state === "removed";
  return (
    <span className={sorted.mini} data-steps={steps.length} role="img" aria-label={label}>
      {steps.map((step, i) => (
        <span
          key={step}
          className={sorted.miniStep}
          data-state={i < current ? "done" : i === current ? (warn ? "warn" : step === "live" ? "done" : "now") : "open"}
        />
      ))}
    </span>
  );
}

/** Zustand als Etikett, Schritte, Satz – und bei einem Update die Version, die Nutzer gerade haben. */
export async function StoreBlock({ app, lang }: { app: PortalApp; lang: Lang }) {
  const t = await getTranslations("sorted.store");
  const store = storeOf(app);
  const sentence = await storeSentence(store, app.platform, lang);
  return (
    <div className={sorted.store}>
      <p>
        <Pill tone={storeTone(store.state)}>{t(app.platform === "android" && store.state === "approved" ? "state.rollout" : `state.${store.state}`)}</Pill>
      </p>
      <div className="mt-5">
        <StoreSteps store={store} platform={app.platform} size="sm" />
      </div>
      <p className={sorted.sentence}>{sentence}</p>
      {isUpdate(store) && store.liveVersion ? <p className={styles.hint}>{t("updateLive", { live: store.liveVersion })}</p> : null}
    </div>
  );
}

/** Neueste Bewertungen: Sterne, Titel, Text, Datum, Version – ohne Namen. */
export async function Reviews({ reviews, lang }: { reviews: AppReview[]; lang: Lang }) {
  const t = await getTranslations("sorted.store.reviews");
  if (reviews.length === 0) return null;
  return (
    <div className={styles.divide}>
      <p className={`${styles.cardLabel} mb-3`}>{t("title")}</p>
      <ul className={sorted.reviews}>
        {reviews.slice(0, 3).map((review, i) => (
          <li key={`${review.date}-${i}`} className={sorted.review}>
            <p className={sorted.reviewStars} aria-label={t("stars", { n: review.rating })} role="img">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} aria-hidden="true" data-on={n <= review.rating ? "" : undefined} strokeWidth={0} />
              ))}
            </p>
            {review.title ? <p className={sorted.reviewTitle}>{review.title}</p> : null}
            {review.text ? <p className={sorted.reviewText}>{review.text}</p> : null}
            <p className={styles.hint}>
              {[dateOf(review.date, lang), review.version ? t("version", { v: review.version }) : null, countryName(review.country, intlLocale(lang))]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
