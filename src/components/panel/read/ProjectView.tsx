import {
  ArrowLeft,
  ArrowUpRight,
  ChartColumn,
  Gauge,
  Hourglass,
  PauseCircle,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CountUp } from "@/components/charts/CountUp";
import { ScoreRing } from "@/components/charts/Marks";
import { compare, formatMs, formatNumber, formatUptime } from "@/components/charts/number";
import { SegLinks } from "@/components/charts/SegLinks";
import { TimeChart, type ChartSeries } from "@/components/charts/TimeChart";
import { Link } from "@/components/Link";
import type { Lang } from "@/lib/langs";
import type { PortalActivity, PortalFeatures, PortalVisitors, PortalWebsites } from "@/server/cc/types";
import { axisFor, chartKind, dayAxis } from "./chart-data";
import type { ProjectData } from "./data";
import { dateOf, dateTimeShort, dayShort, daysBetween, today as todayIso } from "./dates";
import { isKnownMetric, scoreTone } from "./logic";
import { KIND_ICON, projectKind } from "./OverviewView";
import { PROJECT_RANGES, withQuery } from "./params";
import { AppCard } from "./AppCard";
import { ServerCard } from "./OverviewSorted";
import { isInternalApp, projectArea, projectName } from "./sort";
import { STAGE_STEPS, Steps, stepNumber } from "./Steps";
import { daysText } from "./text";
import { Card, Delta, Empty, MoreLink, Page, PageHead, PartUnavailable, Pill, SectionHead } from "./ui";
import styles from "./read.module.css";

type Ok = Extract<ProjectData, { state: "ok" }>;

/**
 * Projekat: Stand in Schritten, Fortschritt, nächster Schritt – und je nach Art die Zahlen dazu:
 * Website (Status, Erreichbarkeit, Antwortzeit, Ladezeit-Noten, Besucher) oder App (Version,
 * Bewertung, Downloads, aktive Geräte, Verlauf), dazu Zahlen aus dem Geschäft.
 */
export async function ProjectView({
  data,
  features,
  lang,
  now,
  path,
}: {
  data: Ok;
  features: PortalFeatures | null;
  lang: Lang;
  now: number;
  /** Adresse dieser Seite – der Umschalter für den Zeitraum hängt seine Angabe daran */
  path: string;
}) {
  const { project, days } = data;
  const t = await getTranslations("projectDetail");
  const p = await getTranslations("project");
  const common = await getTranslations("readCommon");
  const nav = await getTranslations("nav");
  const kind = projectKind(project.type);
  const Icon = KIND_ICON[kind];
  const percent = typeof project.progressPercent === "number" ? Math.min(100, Math.max(0, Math.round(project.progressPercent))) : null;
  const step = stepNumber(project.stage);
  const dueIn = project.nextStep?.dueDate ? daysBetween(todayIso(now), project.nextStep.dueDate) : null;

  const sites = data.websites?.ok ? data.websites.data : [];
  const apps = data.apps?.ok ? data.apps.data : [];
  const internalApp = projectArea(project.type) === "apps" && isInternalApp(projectName(project), [project], apps);
  const visitorSites = data.visitors?.ok ? data.visitors.data : [];
  const usage = data.usage?.ok ? data.usage.data : [];
  const metrics = data.activity?.ok ? data.activity.data : [];
  const hasCharts = visitorSites.length > 0 || usage.some((u) => u.daily.length > 0) || metrics.length > 0;

  return (
    <Page>
      <PageHead
        eyebrow={
          <>
            <Link href="/">
              <ArrowLeft aria-hidden="true" strokeWidth={2} />
              {nav("overview")}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="inline-flex items-center gap-1.5">
              <Icon aria-hidden="true" strokeWidth={1.75} />
              {p(`type.${kind}`)}
            </span>
          </>
        }
        title={projectName(project)}
        tools={
          hasCharts ? (
            <SegLinks
              label={t("range.label")}
              current={String(days)}
              items={PROJECT_RANGES.map((d) => ({
                key: String(d),
                href: withQuery(path, { dana: d === 30 ? null : d }),
                label: t("range.days", { days: d }),
              }))}
            />
          ) : undefined
        }
      >
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-site-small text-site-fg-2">
          <Pill tone={project.stage === "live" ? "dark" : "none"}>{p(`stage.${project.stage}`)}</Pill>
          {project.domain ? <span className="break-all">{project.domain}</span> : null}
        </p>
      </PageHead>

      <div className={styles.body}>
        <div className={styles.grid}>
          <Card level={2} className={styles.c7} label={t("state.label")}>
            {project.stage === "paused" ? (
              <Empty icon={PauseCircle} title={t("state.pausedTitle")} text={t("state.pausedText")} />
            ) : (
              <Steps stage={project.stage} />
            )}
            {percent !== null || step !== null ? (
              <div className={styles.divide}>
                {percent !== null ? <progress className="site-progress" max={100} value={percent} aria-labelledby="napredak" /> : null}
                <div className={styles.progressRow}>
                  {percent !== null ? (
                    <p id="napredak" className="font-semibold text-site-fg-1">
                      {p("progress", { percent })}
                    </p>
                  ) : (
                    <span />
                  )}
                  {step !== null ? <p className="text-site-fg-2">{p("step", { current: step, total: STAGE_STEPS.length })}</p> : null}
                </div>
              </div>
            ) : null}
            <p className={`${styles.hint} ${styles.push}`}>{p("updated", { date: dateOf(project.updatedAt, lang) })}</p>
          </Card>

          <Card level={2} className={styles.c5} label={p("next")} tone={project.nextStep?.waitingFor === "customer" ? "accent" : undefined}>
            {project.nextStep ? (
              <>
                <p className={styles.nextText}>{project.nextStep.text}</p>
                <p className={`${styles.who} ${styles.push}`} data-side={project.nextStep.waitingFor}>
                  <span className={styles.whoDot} aria-hidden="true" />
                  <span>{p(`waiting.${project.nextStep.waitingFor}`)}</span>
                </p>
                {project.nextStep.dueDate ? (
                  <p className={styles.hint}>
                    {p("due", { date: dayShort(project.nextStep.dueDate, lang) })}
                    {dueIn !== null ? ` · ${daysText(common, dueIn)}` : ""}
                  </p>
                ) : null}
              </>
            ) : (
              <Empty icon={Hourglass} title={t("next.none")} text={t("next.noneText")} />
            )}
          </Card>
        </div>

        {projectArea(project.type) === "system" ? <SystemBlock data={data} lang={lang} /> : null}

        {data.websites && !data.websites.ok ? (
          <div className={styles.section}>
            <PartUnavailable />
          </div>
        ) : null}
        {sites.map((site) => (
          <WebsiteBlock
            key={site.domain}
            site={site}
            visitors={visitorSites.filter((v) => v.host === site.domain)}
            features={features}
            lang={lang}
            days={days}
            now={now}
          />
        ))}
        {/* Besucherzählungen dieses Projekts, die zu keiner überwachten Website gehören */}
        {visitorSites.filter((v) => !sites.some((s) => s.domain === v.host)).length > 0 ? (
          <section className={styles.section}>
            <SectionHead title={nav("visitors")} />
            <div className={styles.grid}>
              {visitorSites
                .filter((v) => !sites.some((s) => s.domain === v.host))
                .map((v) => (
                  <VisitorsCard key={v.siteId} site={v} lang={lang} days={days} now={now} linked={Boolean(features?.visitors)} />
                ))}
            </div>
          </section>
        ) : null}

        {data.apps && !data.apps.ok ? (
          <div className={styles.section}>
            <PartUnavailable />
          </div>
        ) : null}
        {internalApp ? (
          <section className={styles.section} aria-labelledby="interna">
            <SectionHead id="interna" title={(await getTranslations("sorted"))("internal.label")} text={(await getTranslations("sorted"))("internal.text")} />
          </section>
        ) : apps.length > 0 ? (
          <section className={styles.section} aria-labelledby="aplikacije">
            <SectionHead id="aplikacije" title={t("apps.title")} text={t("apps.intro")} />
            <div className={styles.grid}>
              {apps.map((app) => (
                <AppCard key={app.appId} app={app} usage={usage.find((u) => u.appId === app.appId) ?? null} lang={lang} days={days} now={now} single={apps.length === 1} />
              ))}
            </div>
          </section>
        ) : null}

        {metrics.length > 0 ? (
          <section className={styles.section} aria-labelledby="poslovanje">
            <SectionHead id="poslovanje" title={t("activity.title")} text={t("activity.intro", { days })} />
            <div className={styles.grid}>
              {metrics.map((metric) => (
                <MetricCard key={metric.key} metric={metric} lang={lang} days={days} now={now} single={metrics.length === 1} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </Page>
  );
}

// ---- Technik im Hintergrund --------------------------------------------------------------------

async function SystemBlock({ data, lang }: { data: Ok; lang: Lang }) {
  const t = await getTranslations("sorted");
  const info = data.system?.ok ? data.system.data : null;
  return (
    <section className={styles.section} aria-labelledby="sistem">
      <SectionHead id="sistem" title={t("sections.system")} text={t("systemProject")} />
      <ServerCard
        project={data.project}
        info={info}
        phone={data.hasApps}
        browser={data.hasSites}
        lang={lang}
        linked={false}
        heading="h3"
      />
    </section>
  );
}

// ---- Website ------------------------------------------------------------------------------------

async function WebsiteBlock({
  site,
  visitors,
  features,
  lang,
  days,
  now,
}: {
  site: PortalWebsites["items"][number];
  visitors: PortalVisitors["sites"];
  features: PortalFeatures | null;
  lang: Lang;
  days: number;
  now: number;
}) {
  const t = await getTranslations("projectDetail.site");
  const common = await getTranslations("readCommon");
  const id = `sajt-${site.domain.replace(/[^a-z0-9]+/gi, "-")}`;
  const tone = site.status === "up" ? "ok" : site.status === "down" ? "bad" : "none";

  return (
    <section className={styles.section} aria-labelledby={id}>
      <SectionHead
        id={id}
        title={t("title", { domain: site.domain })}
        action={
          site.url ? (
            <a href={site.url} target="_blank" rel="noopener noreferrer" className={styles.more}>
              {t("open")}
              <span className="sr-only"> ({common("newTab")})</span>
              <ArrowUpRight aria-hidden="true" strokeWidth={2} />
            </a>
          ) : undefined
        }
      />
      <div className={styles.grid}>
        <Card className={styles.c6} label={t("status.label")} aside={features?.uptime ? <MoreLink href="/dostupnost">{t("status.more")}</MoreLink> : undefined}>
          <p>
            <Pill tone={tone} dot>
              {t(`status.${site.status}`)}
            </Pill>
          </p>
          {site.status === "down" && site.downSince ? <p className={styles.hint}>{t("status.since", { time: dateTimeShort(site.downSince, lang) })}</p> : null}
          <dl className={`${styles.metrics} ${styles.divide}`}>
            <div className={styles.metric}>
              <dt className={styles.metricLabel}>{t("uptime")}</dt>
              {site.uptime30dPercent !== null ? (
                <dd className={styles.metricValue}>{formatUptime(site.uptime30dPercent, lang)}</dd>
              ) : (
                <dd className={styles.metricValue} data-empty="">
                  {common("noData")}
                </dd>
              )}
            </div>
            <div className={styles.metric}>
              <dt className={styles.metricLabel}>{t("latency")}</dt>
              {site.avgLatencyMs !== null ? (
                <dd className={styles.metricValue}>{formatMs(site.avgLatencyMs, lang)}</dd>
              ) : (
                <dd className={styles.metricValue} data-empty="">
                  {common("noData")}
                </dd>
              )}
              <dd className={styles.metricSub}>{t("latencyHint")}</dd>
            </div>
          </dl>
        </Card>

        <Card className={styles.c6} label={t("speed.label")}>
          {site.speed && (site.speed.performance !== null || site.speed.seo !== null) ? (
            <>
              <ul className={styles.scores}>
                {(["performance", "seo"] as const).map((key) => {
                  const score = site.speed?.[key] ?? null;
                  return (
                    <li key={key} className={styles.score}>
                      {score !== null ? (
                        <ScoreRing score={score} tone={scoreTone(score)}>
                          {formatNumber(Math.round(score), lang)}
                        </ScoreRing>
                      ) : (
                        <ScoreRing score={0} tone="none">
                          –
                        </ScoreRing>
                      )}
                      <p>
                        {t(`speed.${key}`)}
                        <small>{score !== null ? t(`speed.grade.${scoreTone(score)}`) : common("noData")}</small>
                      </p>
                    </li>
                  );
                })}
              </ul>
              <p className={`${styles.hint} ${styles.push}`}>{t("speed.hint", { date: dateOf(site.speed.measuredAt, lang) })}</p>
            </>
          ) : (
            <Empty icon={Gauge} title={t("speed.none")} text={t("speed.noneText")} />
          )}
        </Card>

        {visitors.length > 0 ? (
          visitors.map((v) => <VisitorsCard key={v.siteId} site={v} lang={lang} days={days} now={now} linked={Boolean(features?.visitors)} />)
        ) : (
          <Card label={t("visitors.label")}>
            <Empty icon={ChartColumn} title={t("visitors.offTitle")} text={t("visitors.offText")} />
          </Card>
        )}
      </div>
    </section>
  );
}

async function VisitorsCard({
  site,
  lang,
  days,
  now,
  linked,
}: {
  site: PortalVisitors["sites"][number];
  lang: Lang;
  days: number;
  now: number;
  linked: boolean;
}) {
  const t = await getTranslations("projectDetail.site.visitors");
  const charts = await getTranslations("charts");
  const common = await getTranslations("readCommon");
  const dayList = site.daily.map((d) => d.day);
  const axis = dayAxis(dayList, lang, now, charts("today"));
  const visits = site.daily.map((d) => d.visits);
  const change = compare(site.totals.visits, site.totals.visitsPrev);
  const series: ChartSeries[] = [{ key: "visits", name: charts("visits"), values: visits, kind: chartKind(visits.length), tone: "accent" }];

  return (
    <Card
      label={t("chartLabel", { host: site.host, days })}
      aside={linked ? <MoreLink href={withQuery("/posjete", { sajt: site.siteId, dana: days === 30 ? null : days })}>{t("more")}</MoreLink> : undefined}
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <p className={styles.num}>
          <CountUp value={site.totals.visits} lang={lang} />
          <span className={styles.unit}>{t("unit")}</span>
        </p>
        <p className={`${styles.hintRow} mt-0`}>
          <Delta
            trend={change.trend}
            percent={change.percent}
            lang={lang}
            newLabel={common("delta.newLabel")}
            text={common(`delta.text.${change.trend}`, { percent: change.percent ?? 0 })}
          />
          {change.trend !== "none" ? <span>{t("versus", { days })}</span> : null}
        </p>
      </div>
      <TimeChart
        key={`${site.siteId}-${days}`}
        lang={lang}
        labels={axis.labels}
        ticks={axis.ticks}
        todayIndex={axis.todayIndex}
        series={series}
        axis={axisFor(visits)}
        alt={charts("visitsAlt", { host: site.host, days })}
        caption={charts("visitsCaption", { host: site.host, days })}
        dayHeader={charts("day")}
        noData={common("noData")}
      />
      {site.euExcluded ? <p className={`${styles.hint} mt-3`}>{common("euExcluded")}</p> : null}
    </Card>
  );
}

// ---- Zahlen aus dem Geschäft --------------------------------------------------------------------

async function MetricCard({
  metric,
  lang,
  days,
  now,
  single,
}: {
  metric: PortalActivity["projects"][number]["metrics"][number];
  lang: Lang;
  days: number;
  now: number;
  single: boolean;
}) {
  const t = await getTranslations("projectDetail.activity");
  const charts = await getTranslations("charts");
  const common = await getTranslations("readCommon");
  // bekannte Schlüssel übersetzt das Panel, unbekannte erscheinen mit dem mitgelieferten Namen
  const name = isKnownMetric(metric.key) ? t(`metric.${metric.key}`) : metric.name;
  const values = metric.daily.map((d) => d.value);
  const axis = dayAxis(
    metric.daily.map((d) => d.day),
    lang,
    now,
    charts("today"),
  );
  const change = compare(metric.total, metric.totalPrevious);

  return (
    <Card className={single ? "" : styles.c6} label={name}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <p className={styles.num}>
          <CountUp value={metric.total} lang={lang} />
          <span className={styles.unit}>{t("unit", { days })}</span>
        </p>
        <p className={`${styles.hintRow} mt-0`}>
          <Delta
            trend={change.trend}
            percent={change.percent}
            lang={lang}
            newLabel={common("delta.newLabel")}
            text={common(`delta.text.${change.trend}`, { percent: change.percent ?? 0 })}
          />
          {change.trend !== "none" ? <span>{t("versus", { n: formatNumber(metric.totalPrevious, lang), days })}</span> : null}
        </p>
      </div>
      <TimeChart
        key={`${metric.key}-${days}`}
        lang={lang}
        size="sm"
        labels={axis.labels}
        ticks={axis.ticks}
        todayIndex={axis.todayIndex}
        series={[{ key: metric.key, name, values, kind: chartKind(values.length), tone: "accent" }]}
        axis={axisFor(values)}
        alt={charts("metricAlt", { name, days })}
        caption={charts("metricCaption", { name, days })}
        dayHeader={charts("day")}
        noData={common("noData")}
      />
    </Card>
  );
}
