import { Link } from "@/components/Link";
import { ArrowUpRight, Box, Check, Globe, Smartphone, type LucideIcon } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { dayToDate, percentOrNull, timestampToDate } from "@/lib/format";
import type { PortalProject, ProjectStage, ProjectType } from "@/server/cc/types";

type Kind = "website" | "app" | "webApp" | "other";

function kindOf(type: ProjectType): Kind {
  if (type === "website") return "website";
  if (type === "ios_app" || type === "android_app") return "app";
  if (type === "web_app") return "webApp";
  return "other";
}

const KIND_ICON: Record<Kind, LucideIcon> = { website: Globe, app: Smartphone, webApp: Globe, other: Box };

/** Schritte in fester Reihenfolge; „pausiert“ ist kein Schritt, sondern ein Zustand. */
const STEPS: readonly Exclude<ProjectStage, "paused">[] = ["planning", "development", "live"];

/**
 * Stand in Schritten wie im Entwurf auf der Website: erledigt = dunkler Kreis mit Haken,
 * aktuell = oranger Kreis, offen = heller Kreis. Der Text sagt dasselbe („Korak 2 od 3“).
 */
async function StageSteps({ stage }: { stage: Exclude<ProjectStage, "paused"> }) {
  const t = await getTranslations("project");
  const current = STEPS.indexOf(stage);
  return (
    <div>
      <ol className="flex items-start" aria-label={t("stageLabel")}>
        {STEPS.map((step, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li
              key={step}
              aria-current={active ? "step" : undefined}
              className="relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center"
            >
              {i > 0 ? (
                <span
                  aria-hidden="true"
                  className={`absolute right-[calc(50%+16px)] top-[13px] h-[2px] w-[calc(100%-32px)] rounded-full ${
                    i <= current ? "bg-site-fg-1" : "bg-site-line-strong"
                  }`}
                />
              ) : null}
              <span
                aria-hidden="true"
                className={`relative flex h-7 w-7 items-center justify-center rounded-full ${
                  done
                    ? "bg-site-fg-1 text-site-ink-0"
                    : active
                      ? "bg-site-accent shadow-[0_0_0_5px_rgb(255_90_31/0.18)]"
                      : "bg-site-ink-2 shadow-[inset_0_0_0_2px_var(--color-site-line-strong)]"
                }`}
              >
                {done ? <Check className="h-4 w-4" strokeWidth={2.5} /> : null}
                {active ? <span className="h-2.5 w-2.5 rounded-full bg-site-ink-2" /> : null}
              </span>
              <span
                className={`max-w-full break-words px-1 text-site-small ${
                  active ? "font-semibold text-site-fg-1" : "text-site-fg-2"
                }`}
              >
                {t(`stage.${step}`)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Ein Projekt des Kunden als Karte: Art, Name, Stand, Fortschritt, nächster Schritt. */
export async function ProjectCard({ project }: { project: PortalProject }) {
  const t = await getTranslations("project");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const kind = kindOf(project.type);
  const Icon = KIND_ICON[kind];
  const percent = percentOrNull(project.progressPercent);
  const titleId = `projekat-${project.id}`;

  const due = project.nextStep?.dueDate ? dayToDate(project.nextStep.dueDate) : null;
  const updated = timestampToDate(project.updatedAt);
  const waitingForCustomer = project.nextStep?.waitingFor === "customer";
  const liveHost = project.liveUrl && project.domain ? project.domain : null;
  const stepNo = project.stage === "paused" ? null : STEPS.indexOf(project.stage) + 1;

  return (
    <li className="site-card flex flex-col p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="site-label flex items-center gap-2">
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {t(`type.${kind}`)}
          </p>
          <h3 id={titleId} className="mt-2 break-words text-site-tile text-site-fg-1">
            <Link href={`/projekti/${project.id}`} className="site-card-link" aria-label={t("detailsFor", { name: project.name })}>
              {project.name}
            </Link>
          </h3>
          {project.domain ? <p className="mt-1 break-all text-site-small text-site-fg-2">{project.domain}</p> : null}
        </div>
        <span className="site-chip shrink-0" data-tone={project.stage === "live" ? "dark" : undefined}>
          {t(`stage.${project.stage}`)}
        </span>
      </div>

      {project.stage !== "paused" ? (
        <div className="mt-6">
          <StageSteps stage={project.stage} />
        </div>
      ) : null}

      {percent !== null || stepNo !== null ? (
        <div className="mt-5 border-t border-site-line pt-4 text-site-small">
          {percent !== null ? (
            <progress className="site-progress" max={100} value={percent} aria-labelledby={`${titleId}-napredak`} />
          ) : null}
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            {percent !== null ? (
              <p id={`${titleId}-napredak`} className="font-semibold text-site-fg-1">
                {t("progress", { percent })}
              </p>
            ) : (
              <span />
            )}
            {stepNo !== null ? (
              <p className="text-site-fg-2">{t("step", { current: stepNo, total: STEPS.length })}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {project.nextStep ? (
        <div className="mt-5 rounded-site-tile bg-site-ink-3 p-4 sm:p-5">
          <p className="site-label">{t("next")}</p>
          <p className="mt-2 text-[1.0625rem] font-semibold leading-snug text-site-fg-1">{project.nextStep.text}</p>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-site-small font-medium text-site-fg-2">
            <span className="site-dot" data-tone={waitingForCustomer ? undefined : "quiet"} aria-hidden="true" />
            <span className={waitingForCustomer ? "text-site-fg-1" : undefined}>
              {t(`waiting.${project.nextStep.waitingFor}`)}
            </span>
            {due ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{t("due", { date: format.dateTime(due, { day: "numeric", month: "short", timeZone: "UTC" }) })}</span>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-5 text-site-small text-site-fg-3">
        {updated ? (
          <p>{t("updated", { date: format.dateTime(updated, { day: "numeric", month: "short", year: "numeric" }) })}</p>
        ) : (
          <span />
        )}
        {project.liveUrl && liveHost ? (
          <a
            href={project.liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="site-card-raise inline-flex min-h-11 items-center gap-1 rounded-lg font-semibold text-site-accent-text hover:text-site-fg-1"
          >
            {t("visit", { domain: liveHost })}
            <span className="sr-only"> ({common("newTab")})</span>
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          </a>
        ) : null}
      </div>
    </li>
  );
}
