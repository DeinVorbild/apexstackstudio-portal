import { ChartColumn, Clock3, Gauge, Info, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BarRows, type RowItem } from "@/components/charts/BarRows";
import { CountUp } from "@/components/charts/CountUp";
import { compare, formatMs, formatNumber, formatPercent } from "@/components/charts/number";
import { SegLinks } from "@/components/charts/SegLinks";
import { TimeChart, type ChartSeries } from "@/components/charts/TimeChart";
import type { Lang } from "@/lib/langs";
import type { Count, PortalVisitorDetail } from "@/server/cc/types";
import { axisFor, chartKind, dayAxis } from "./chart-data";
import type { VisitorsData } from "./data";
import { dateTimeShort, dayFull, dayShort } from "./dates";
import { countryName } from "./geo";
import { averagePerDay, pagesPerVisit } from "./logic";
import { VISITOR_RANGES, withQuery } from "./params";
import { Card, Delta, Empty, Note, Page, PageHead, PartUnavailable, SectionHead } from "./ui";
import styles from "./read.module.css";

type Ok = Extract<VisitorsData, { state: "ok" }>;

/** Liste mit Balken: Anteil am größten Wert bestimmt die Länge, dazu der Anteil an der Summe in Prozent. */
function rows(items: readonly Count[], lang: Lang, label: (name: string) => string, limit = 8): RowItem[] {
  const shown = items.slice(0, limit);
  const top = Math.max(1, ...shown.map((item) => item.count));
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return shown.map((item, i) => ({
    id: `${i}-${item.name}`,
    label: label(item.name),
    value: formatNumber(item.count, lang),
    ratio: item.count / top,
    note: total > 0 ? formatPercent((item.count / total) * 100, lang) : undefined,
  }));
}

/**
 * Posjete: Verlauf von Besuchen und Seitenaufrufen im gewählten Zeitraum mit Vergleich zum Zeitraum
 * davor, „heute bis jetzt gegen gestern“, und die Details der letzten 7 Tage (Seiten, Herkunft,
 * Länder, Geräte, Browser, Ladezeit).
 */
export async function VisitorsView({ data, lang, now, title, path }: { data: Ok; lang: Lang; now: number; title: string; path: string }) {
  const t = await getTranslations("visitors");
  const charts = await getTranslations("charts");
  const common = await getTranslations("readCommon");
  const { site, days } = data;

  const dayList = site.daily.map((d) => d.day);
  const axis = dayAxis(dayList, lang, now, charts("today"));
  const visits = site.daily.map((d) => d.visits);
  const pageViews = site.daily.map((d) => d.pageViews);
  const series: ChartSeries[] = [
    { key: "visits", name: charts("visits"), values: visits, kind: chartKind(visits.length), tone: "accent" },
    { key: "pageViews", name: charts("pageViews"), values: pageViews, kind: "line", tone: "ink" },
  ];
  const visitsChange = compare(site.totals.visits, site.totals.visitsPrev);
  const viewsChange = compare(site.totals.pageViews, site.totals.pageViewsPrev);
  // Durchschnitt ohne den laufenden Tag – er ist erst zum Teil gezählt
  const full = axis.todayIndex === null ? visits : visits.slice(0, -1);
  const average = averagePerDay(full);
  const perVisit = pagesPerVisit(site.totals.visits, site.totals.pageViews);
  const euExcluded = site.euExcluded || (data.detail.ok && data.detail.data.euExcluded);
  const href = (query: { sajt?: string; dana?: number }) =>
    withQuery(path, {
      sajt: (query.sajt ?? site.siteId) === data.sites[0]?.siteId ? null : (query.sajt ?? site.siteId),
      dana: (query.dana ?? days) === 30 ? null : (query.dana ?? days),
    });

  return (
    <Page>
      <PageHead
        title={title}
        intro={t("intro")}
        tools={
          <>
            {data.sites.length > 1 ? (
              <SegLinks
                variant="pills"
                label={t("site.label")}
                current={site.siteId}
                items={data.sites.map((s) => ({ key: s.siteId, href: href({ sajt: s.siteId }), label: s.host }))}
              />
            ) : null}
            <SegLinks
              label={t("range.label")}
              current={String(days)}
              items={VISITOR_RANGES.map((d) => ({ key: String(d), href: href({ dana: d }), label: t("range.days", { days: d }) }))}
            />
          </>
        }
      />

      <div className={styles.body}>
        {euExcluded ? (
          <div className="mb-[var(--gap)]">
            <Note icon={Info}>{common("euExcluded")}</Note>
          </div>
        ) : null}

        <div className={styles.grid}>
          <Card level={2} label={t("chart.label", { host: site.host, days })}>
            <dl className={`${styles.metrics} mb-6`} data-cols="4">
              <div className={styles.metric}>
                <dt className={styles.metricLabel}>{charts("visits")}</dt>
                <dd className={styles.num}>
                  <CountUp value={site.totals.visits} lang={lang} />
                </dd>
                <dd className={`${styles.hintRow} mt-2`}>
                  <Delta
                    trend={visitsChange.trend}
                    percent={visitsChange.percent}
                    lang={lang}
                    newLabel={common("delta.newLabel")}
                    text={common(`delta.text.${visitsChange.trend}`, { percent: visitsChange.percent ?? 0 })}
                  />
                </dd>
              </div>
              <div className={styles.metric}>
                <dt className={styles.metricLabel}>{charts("pageViews")}</dt>
                <dd className={styles.num}>
                  <CountUp value={site.totals.pageViews} lang={lang} />
                </dd>
                <dd className={`${styles.hintRow} mt-2`}>
                  <Delta
                    trend={viewsChange.trend}
                    percent={viewsChange.percent}
                    lang={lang}
                    newLabel={common("delta.newLabel")}
                    text={common(`delta.text.${viewsChange.trend}`, { percent: viewsChange.percent ?? 0 })}
                  />
                </dd>
              </div>
              <div className={styles.metric}>
                <dt className={styles.metricLabel}>{t("total.average")}</dt>
                {average !== null ? (
                  <dd className={styles.metricValue}>
                    <CountUp value={Math.round(average)} lang={lang} />
                  </dd>
                ) : (
                  <dd className={styles.metricValue} data-empty="">
                    {common("noData")}
                  </dd>
                )}
                <dd className={styles.metricSub}>{t("total.averageHint")}</dd>
              </div>
              <div className={styles.metric}>
                <dt className={styles.metricLabel}>{t("total.perVisit")}</dt>
                {perVisit !== null ? (
                  <dd className={styles.metricValue}>
                    <CountUp value={perVisit} decimals={1} lang={lang} />
                  </dd>
                ) : (
                  <dd className={styles.metricValue} data-empty="">
                    {common("noData")}
                  </dd>
                )}
                <dd className={styles.metricSub}>{t("total.perVisitHint")}</dd>
              </div>
            </dl>
            <p className={`${styles.hint} mb-5 mt-0`}>{t("total.versus", { days })}</p>
            <TimeChart
              key={`${site.siteId}-${days}`}
              lang={lang}
              labels={axis.labels}
              ticks={axis.ticks}
              todayIndex={axis.todayIndex}
              series={series}
              axis={axisFor(visits, pageViews)}
              alt={charts("visitorsAlt", { host: site.host, days })}
              caption={charts("visitorsCaption", { host: site.host, days })}
              dayHeader={charts("day")}
              noData={common("noData")}
            />
          </Card>

          <TodayCard data={data} lang={lang} />

          <Card level={2} className={styles.c7} label={t("explain.title")}>
            <p className={styles.prose}>{t.rich("explain.visits", { b: (chunks) => <strong>{chunks}</strong> })}</p>
            <p className={styles.prose}>{t.rich("explain.pageViews", { b: (chunks) => <strong>{chunks}</strong> })}</p>
            <p className={styles.prose}>{t("explain.privacy")}</p>
          </Card>
        </div>

        <section className={styles.section} aria-labelledby="detalji">
          {data.detail.ok ? (
            <Details detail={data.detail.data} lang={lang} />
          ) : (
            <>
              <SectionHead id="detalji" title={t("details.title")} />
              <PartUnavailable />
            </>
          )}
        </section>
      </div>
    </Page>
  );
}

async function TodayCard({ data, lang }: { data: Ok; lang: Lang }) {
  const t = await getTranslations("visitors.today");
  const common = await getTranslations("readCommon");
  if (!data.today.ok) {
    return (
      <Card level={2} className={styles.c5} label={t("label")}>
        <PartUnavailable />
      </Card>
    );
  }
  const { entry, until, source } = data.today.data;
  if (!entry) {
    return (
      <Card level={2} className={styles.c5} label={t("label")}>
        <Empty icon={Clock3} title={t("none")} />
      </Card>
    );
  }
  const change = compare(entry.visits, entry.visitsBefore);
  return (
    <Card level={2} className={styles.c5} label={until ? t("labelUntil", { until }) : t("label")}>
      <p className={styles.num} data-size="xl">
        <CountUp value={entry.visits} lang={lang} />
      </p>
      <p className={styles.numLabel}>{t("visits")}</p>
      <p className={styles.hintRow}>
        <Delta
          trend={change.trend}
          percent={change.percent}
          lang={lang}
          newLabel={common("delta.newLabel")}
          text={common(`delta.text.${change.trend}`, { percent: change.percent ?? 0 })}
        />
        <span>{t("yesterday", { n: formatNumber(entry.visitsBefore, lang) })}</span>
      </p>
      <dl className={`${styles.metrics} ${styles.divide}`}>
        <div className={styles.metric}>
          <dt className={styles.metricLabel}>{t("pageViews")}</dt>
          <dd className={styles.metricValue}>
            <CountUp value={entry.pageViews} lang={lang} />
          </dd>
        </div>
      </dl>
      <p className={`${styles.hint} ${styles.push}`}>{t(source === "live" ? "live" : "stored")}</p>
    </Card>
  );
}

async function Details({ detail, lang }: { detail: PortalVisitorDetail; lang: Lang }) {
  const t = await getTranslations("visitors.details");
  const common = await getTranslations("readCommon");
  const device = (name: string) => {
    const key = name.trim().toLowerCase();
    return key === "mobile" || key === "desktop" || key === "tablet" ? t(`device.${key}`) : name;
  };
  const lists: Array<{ key: string; title: string; items: RowItem[]; wide: boolean }> = [
    { key: "pages", title: t("pages"), items: rows(detail.topPages, lang, (name) => name || "/"), wide: true },
    { key: "referrers", title: t("referrers"), items: rows(detail.referrers, lang, (name) => (name.trim() === "" ? t("direct") : name)), wide: true },
    { key: "countries", title: t("countries"), items: rows(detail.countries, lang, (name) => countryName(name, lang) ?? t("unknownCountry"), 6), wide: false },
    { key: "devices", title: t("devices"), items: rows(detail.devices, lang, device, 6), wide: false },
    { key: "browsers", title: t("browsers"), items: rows(detail.browsers, lang, (name) => name || t("unknownCountry"), 6), wide: false },
  ];
  const { p50, p75 } = detail.loadTimeMs;

  return (
    <>
      <SectionHead
        id="detalji"
        title={t("title")}
        text={
          <>
            {detail.period ? t("period", { from: dayShort(detail.period.from, lang), to: dayFull(detail.period.to, lang) }) : common("noData")}
            {detail.updatedAt ? ` · ${t("updated", { time: dateTimeShort(detail.updatedAt, lang) })}` : ""}
          </>
        }
      />
      <div className={styles.grid}>
        {lists.map((list) => (
          <Card key={list.key} className={list.wide ? styles.c6 : styles.c4} label={list.title}>
            {list.items.length > 0 ? <BarRows items={list.items} /> : <Empty icon={ChartColumn as LucideIcon} title={t("empty")} />}
          </Card>
        ))}
        <Card label={t("load.label")}>
          {p50 !== null || p75 !== null ? (
            <dl className={styles.metrics}>
              <div className={styles.metric}>
                <dt className={styles.metricLabel}>{t("load.p50")}</dt>
                {p50 !== null ? (
                  <dd className={styles.metricValue}>{formatMs(p50, lang)}</dd>
                ) : (
                  <dd className={styles.metricValue} data-empty="">
                    {common("noData")}
                  </dd>
                )}
                <dd className={styles.metricSub}>{t("load.p50Hint")}</dd>
              </div>
              <div className={styles.metric}>
                <dt className={styles.metricLabel}>{t("load.p75")}</dt>
                {p75 !== null ? (
                  <dd className={styles.metricValue}>{formatMs(p75, lang)}</dd>
                ) : (
                  <dd className={styles.metricValue} data-empty="">
                    {common("noData")}
                  </dd>
                )}
                <dd className={styles.metricSub}>{t("load.p75Hint")}</dd>
              </div>
            </dl>
          ) : (
            <Empty icon={Gauge} title={t("load.none")} />
          )}
        </Card>
      </div>
    </>
  );
}

/** Keine Besucherzählung eingerichtet: ehrlich sagen, nie „0 Besuche“. */
export async function VisitorsOff({ title }: { title: string }) {
  const t = await getTranslations("visitors");
  return (
    <Page>
      <PageHead title={title} intro={t("intro")} />
      <div className="max-w-[720px]">
        <Card>
          <Empty icon={ChartColumn} title={t("off.title")} text={t("off.text")} />
        </Card>
      </div>
    </Page>
  );
}
