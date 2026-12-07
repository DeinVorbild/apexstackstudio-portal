import { ArrowRight, Download, KeyRound, MonitorSmartphone, Smartphone, Star, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { formatNumber, formatUptime } from "@/components/charts/number";
import { Link } from "@/components/Link";
import type { Lang } from "@/lib/langs";
import type { AppStoreInfo, PortalApp, PortalProject, PortalUptime } from "@/server/cc/types";
import { StoreMini, storeSentence } from "./AppStore";
import { dateOf, dateTimeShort, dayShort } from "./dates";
import { ServerScene } from "./ServerScene";
import { Steps } from "./Steps";
import { durationText } from "./text";
import { projectName, storeOf, systemInfo, systemKind, type AppGroup, type SystemInfo } from "./sort";
import { Card, Pill } from "./ui";
import styles from "./read.module.css";
import sorted from "./sorted.module.css";

type Platform = PortalApp["platform"];
interface PlatformRow {
  key: string;
  platform: Platform;
  store: AppStoreInfo;
  app: PortalApp | null;
}

/** Plattform-Zeilen einer Gruppe: jede App, dazu App-Projekte ohne App-Eintrag (Stand aus dem Projekt). */
function rowsOf(group: AppGroup): PlatformRow[] {
  const rows: PlatformRow[] = group.apps.map((app) => ({ key: app.appId, platform: app.platform, store: storeOf(app), app }));
  for (const project of group.projects) {
    const platform: Platform = project.type === "ios_app" ? "ios" : "android";
    if (rows.some((r) => r.platform === platform)) continue;
    rows.push({
      key: project.id,
      platform,
      app: null,
      store: {
        state: project.stage === "live" ? "live" : "development",
        since: null,
        version: null,
        releaseAt: null,
        liveVersion: null,
        liveSince: null,
      },
    });
  }
  return rows.sort((a, b) => (a.platform === b.platform ? 0 : a.platform === "ios" ? -1 : 1));
}

const PLATFORM_ICON: Record<Platform, LucideIcon> = { ios: Smartphone, android: MonitorSmartphone };

/** Karte einer App (iPhone und Android zusammen) auf der Startseite. */
export async function AppGroupTile({
  group,
  lang,
  appsPage,
  single,
}: {
  group: AppGroup;
  lang: Lang;
  /** gibt es die Seite „Aplikacije“? Sonst führt der Link zum ersten Projekt */
  appsPage: boolean;
  single: boolean;
}) {
  const t = await getTranslations("sorted");
  const p = await getTranslations("project");
  const rows = rowsOf(group);
  const href = appsPage ? `/aplikacije#${group.slug}` : group.projects[0] ? `/projekti/${group.projects[0].id}` : "/aplikacije";
  const titleId = `aplikacija-${group.slug}`;
  const updated = group.projects.map((pr) => pr.updatedAt).sort().at(-1) ?? null;
  const sentences = await Promise.all(rows.map((row) => storeSentence(row.store, row.platform, lang)));

  return (
    <Card as="li" className={`${single ? "" : styles.c6} ${styles.tile}`}>
      <p className="site-label flex items-center gap-2">
        <Smartphone aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        {p("type.app")}
      </p>
      <h3 id={titleId} className="mt-2 break-words text-site-tile text-site-fg-1">
        <Link href={href} className={`site-card-link ${styles.tileLink}`}>
          {group.name}
        </Link>
      </h3>

      {rows.length > 0 ? (
        <ul className={sorted.platforms}>
          {rows.map((row, i) => {
            const Icon = PLATFORM_ICON[row.platform];
            const app = row.app;
            const hasRating = app !== null && app.rating !== null && app.ratingCount > 0;
            const downloads = app?.downloads ?? null;
            const state = t(row.platform === "android" && row.store.state === "approved" ? "store.state.rollout" : `store.state.${row.store.state}`);
            return (
              <li key={row.key} className={sorted.platform}>
                <div className={sorted.platformHead}>
                  <span className={sorted.platformName}>
                    <Icon aria-hidden="true" strokeWidth={1.75} />
                    {t(`appCard.platform.${row.platform}`)}
                  </span>
                  <span className={sorted.platformState}>
                    <StoreMini store={row.store} platform={row.platform} label={`${t("store.stepsLabel")}: ${state}`} />
                    <span aria-hidden="true">{state}</span>
                  </span>
                </div>
                <p className={sorted.platformText}>{sentences[i]}</p>
                {hasRating || downloads ? (
                  <p className={sorted.platformFacts}>
                    {hasRating && app.rating !== null ? (
                      <span>
                        <Star aria-hidden="true" className="fill-site-accent text-site-accent" strokeWidth={0} />
                        {t.rich("appCard.rating", { n: formatNumber(app.rating, lang, 1), b: (c) => <b>{c}</b> })}
                      </span>
                    ) : null}
                    {downloads ? (
                      <span>
                        <Download aria-hidden="true" strokeWidth={1.75} />
                        {t.rich("appCard.downloads", { n: formatNumber(downloads.last30Days, lang), b: (c) => <b>{c}</b> })}
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`${styles.hint} mt-4`}>{t("appCard.noPlatforms")}</p>
      )}

      {group.nextSteps.map((step) => (
        <div key={step.text} className="mt-5 rounded-site-tile bg-site-ink-3 p-4 sm:p-5">
          <p className="site-label">{p("next")}</p>
          <p className="mt-2 text-[1.0625rem] font-semibold leading-snug text-site-fg-1">{step.text}</p>
          <p className={`${styles.who} mt-3`} data-side={step.waitingFor}>
            <span className={styles.whoDot} aria-hidden="true" />
            <span>{p(`waiting.${step.waitingFor}`)}</span>
            {step.dueDate ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{p("due", { date: dayShort(step.dueDate, lang) })}</span>
              </>
            ) : null}
          </p>
        </div>
      ))}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-5 text-site-small text-site-fg-3">
        {updated ? <p>{p("updated", { date: dateOf(updated, lang) })}</p> : <span />}
        <span className="inline-flex min-h-11 items-center gap-1 font-semibold text-site-accent-text" aria-hidden="true">
          {t("appCard.details")}
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </span>
      </div>
    </Card>
  );
}

/**
 * Technik im Hintergrund als Karte mit animiertem Server: Szene, Name, Laien-Satz, Stand,
 * Erreichbarkeit 30 Tage und letzter Ausfall. „Radimo na tome“ nur, wenn wirklich gestört.
 */
export async function ServerCard({
  project,
  info,
  phone,
  browser,
  lang,
  linked = true,
  heading = "h3",
  className = "",
  compact = false,
}: {
  project: PortalProject;
  /** null = Überwachung gibt es nicht oder sie ist gerade nicht erreichbar */
  info: SystemInfo | null;
  phone: boolean;
  browser: boolean;
  lang: Lang;
  /** Name verlinkt auf die Projektseite (auf der Projektseite selbst nicht) */
  linked?: boolean;
  heading?: "h2" | "h3";
  className?: string;
  /** mehrere Karten nebeneinander: Szene über dem Text */
  compact?: boolean;
}) {
  const t = await getTranslations("sorted");
  const common = await getTranslations("readCommon");
  const kind = systemKind(project.type);
  const status = info?.status ?? "unknown";
  const Heading = heading;
  const last = info?.last ?? null;
  const uptime = info?.monitor?.uptimePercent ?? null;

  return (
    <Card as="article" className={`${className} ${sorted.server}`}>
      <div className={sorted.serverGrid} data-compact={compact ? "" : undefined}>
        <ServerScene state={status} phone={phone} browser={browser} size="sm" />
        <div className={sorted.serverText}>
          <p className="site-label">{t(`systemKind.${kind}`)}</p>
          <Heading className="mt-2 break-words text-site-tile text-site-fg-1">
            {linked ? (
              <Link href={`/projekti/${project.id}`} className="hover:underline">
                {projectName(project)}
              </Link>
            ) : (
              projectName(project)
            )}
          </Heading>
          <p className={`${styles.hint} mt-2`}>{t(`systemSentence.${kind}`)}</p>
          {info ? (
            <p className="mt-4 flex flex-wrap items-center gap-2">
              <Pill tone={status === "up" ? "ok" : status === "down" ? "bad" : "none"} dot>
                {t(`systemStatus.${status}`)}
              </Pill>
              {uptime !== null ? (
                <span className={styles.fact}>{t.rich("systemUptime", { n: formatUptime(uptime, lang), b: (c) => <b>{c}</b> })}</span>
              ) : null}
            </p>
          ) : null}
          {status === "down" && last ? (
            <p className={sorted.serverNote} data-tone="bad">
              {t("serverDown", { since: dateTimeShort(last.startedAt, lang) })}
            </p>
          ) : info?.monitor ? (
            <p className={sorted.serverNote}>
              {last && last.endedAt
                ? t("serverLast", {
                    date: dateTimeShort(last.startedAt, lang),
                    duration: last.minutes !== null ? durationText(common, last.minutes) : "–",
                  })
                : t("serverClean")}
            </p>
          ) : info && !info.monitor ? (
            <p className={sorted.serverNote}>{t("serverNoMonitor")}</p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/** Technik im Hintergrund: je Projekt eine Server-Karte. */
export async function SystemList({
  projects,
  uptime,
  phone,
  browser,
  lang,
}: {
  projects: PortalProject[];
  /** null = Überwachung gibt es für diesen Kunden nicht oder sie ist gerade nicht erreichbar */
  uptime: PortalUptime | null;
  phone: boolean;
  browser: boolean;
  lang: Lang;
}) {
  return (
    <div className={styles.grid}>
      {projects.map((project) => (
        <ServerCard
          key={project.id}
          project={project}
          info={uptime ? systemInfo(project, uptime) : null}
          phone={phone}
          browser={browser}
          lang={lang}
          className={projects.length > 1 ? styles.c6 : ""}
          compact={projects.length > 1}
        />
      ))}
    </div>
  );
}


/**
 * Karte einer internen App (nur für den Kunden selbst, nie im Store): Stand des Projekts statt
 * Store-Weg, keine Bewertungen und Downloads. Startseite und Seite „Aplikacije“.
 */
export async function InternalAppTile({
  group,
  lang,
  single,
}: {
  group: AppGroup;
  lang: Lang;
  single: boolean;
}) {
  const t = await getTranslations("sorted");
  const p = await getTranslations("project");
  const rows = rowsOf(group);
  const project = group.projects[0] ?? null;
  const titleId = `interna-${group.slug}`;
  const updated = group.projects.map((pr) => pr.updatedAt).sort().at(-1) ?? null;

  return (
    <Card as="li" className={`${single ? "" : styles.c6} ${styles.tile}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="site-label flex items-center gap-2">
            <KeyRound aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {t("internal.label")}
          </p>
          <h3 id={titleId} className="mt-2 break-words text-site-tile text-site-fg-1">
            {project ? (
              <Link href={`/projekti/${project.id}`} className={`site-card-link ${styles.tileLink}`}>
                {group.name}
              </Link>
            ) : (
              group.name
            )}
          </h3>
        </div>
        {project ? <Pill tone={project.stage === "live" ? "dark" : "none"}>{p(`stage.${project.stage}`)}</Pill> : null}
      </div>

      <p className={`${sorted.platformText} mt-3`}>{t("internal.text")}</p>

      {project && project.stage !== "paused" ? (
        <div className="mt-5">
          <Steps stage={project.stage} />
        </div>
      ) : null}

      {rows.length > 0 ? (
        <ul className={`${styles.facts} mt-5`}>
          {rows.map((row) => {
            const Icon = PLATFORM_ICON[row.platform];
            const version = row.app?.store?.version ?? row.app?.version ?? null;
            return (
              <li key={row.key} className={styles.fact}>
                <Icon aria-hidden="true" strokeWidth={1.75} />
                {t(`appCard.platform.${row.platform}`)}
                {version ? (
                  <>
                    <span aria-hidden="true">·</span>
                    {t("internal.version", { v: version })}
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {group.nextSteps.map((step) => (
        <div key={step.text} className="mt-5 rounded-site-tile bg-site-ink-3 p-4 sm:p-5">
          <p className="site-label">{p("next")}</p>
          <p className="mt-2 text-[1.0625rem] font-semibold leading-snug text-site-fg-1">{step.text}</p>
          <p className={`${styles.who} mt-3`} data-side={step.waitingFor}>
            <span className={styles.whoDot} aria-hidden="true" />
            <span>{p(`waiting.${step.waitingFor}`)}</span>
            {step.dueDate ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{p("due", { date: dayShort(step.dueDate, lang) })}</span>
              </>
            ) : null}
          </p>
        </div>
      ))}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-5 text-site-small text-site-fg-3">
        {updated && dateOf(updated, lang) ? <p>{p("updated", { date: dateOf(updated, lang) ?? "" })}</p> : <span />}
        {project ? (
          <span className="inline-flex min-h-11 items-center gap-1 font-semibold text-site-accent-text" aria-hidden="true">
            {t("internal.details")}
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </span>
        ) : null}
      </div>
    </Card>
  );
}
