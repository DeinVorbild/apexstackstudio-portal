import { Download, MonitorSmartphone, Smartphone, Star } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CountUp } from "@/components/charts/CountUp";
import { Stars } from "@/components/charts/Marks";
import { compare, formatNumber } from "@/components/charts/number";
import { TimeChart, type ChartSeries } from "@/components/charts/TimeChart";
import type { Lang } from "@/lib/langs";
import type { PortalApp, PortalAppUsage } from "@/server/cc/types";
import { Reviews, StoreBlock } from "./AppStore";
import { axisFor, chartKind, dayAxis } from "./chart-data";
import { storeOf } from "./sort";
import { Card, Delta, Empty } from "./ui";
import styles from "./read.module.css";

/**
 * Eine App auf einer Plattform: Weg in den Store, Bewertung, Downloads, aktive Geräte, Verlauf,
 * neueste Bewertungen, Link in den Store. Wird auf der Projektseite und unter „Aplikacije“ gezeigt.
 */
export async function AppCard({
  app,
  usage,
  lang,
  days,
  now,
  single,
  title,
}: {
  app: PortalApp;
  usage: PortalAppUsage["apps"][number] | null;
  lang: Lang;
  days: number;
  now: number;
  single: boolean;
  /** auf der Seite „Aplikacije“: Name der App-Gruppe steht schon darüber */
  title?: string;
}) {
  const t = await getTranslations("projectDetail.apps");
  const charts = await getTranslations("charts");
  const common = await getTranslations("readCommon");
  const downloads = app.downloads ?? null;
  const devices = app.activeDevices ?? null;
  const change = downloads ? compare(downloads.last30Days, downloads.previous30Days) : null;
  const hasRating = app.rating !== null && app.ratingCount > 0;
  // „im Store“ nach dem Store-Weg – eine App mit Update in Prüfung ist trotzdem schon im Store
  const published = storeOf(app).liveVersion !== null || storeOf(app).state === "live";

  const dayList = usage?.daily.map((d) => d.day) ?? [];
  const axis = dayAxis(dayList, lang, now, charts("today"));
  const downloadValues = usage?.daily.map((d) => d.downloads) ?? [];
  const deviceValues = usage?.daily.map((d) => d.activeDevices) ?? [];
  const series: ChartSeries[] = [];
  if (downloadValues.some((v) => v !== null)) {
    series.push({ key: "downloads", name: charts("downloads"), values: downloadValues, kind: chartKind(dayList.length), tone: "accent" });
  }
  if (deviceValues.some((v) => v !== null)) {
    series.push({ key: "devices", name: charts("devices"), values: deviceValues, kind: series.length ? "line" : "area", tone: series.length ? "ink" : "accent" });
  }

  return (
    <Card as="article" className={single ? "" : styles.c6}>
      <div className="min-w-0">
        <p className="site-label flex items-center gap-2">
          {app.platform === "ios" ? <Smartphone aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} /> : <MonitorSmartphone aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />}
          {t(`platform.${app.platform}`)}
        </p>
        <h3 className="mt-2 break-words text-site-tile text-site-fg-1">{title ?? app.name}</h3>
        <p className={styles.hint}>{app.version ? t("version", { version: app.version }) : t("versionNone")}</p>
      </div>

      <div className={styles.divide}>
        <StoreBlock app={app} lang={lang} />
      </div>

      <div className={styles.divide}>
        {hasRating && app.rating !== null ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <p className={styles.num} data-size="xl">
              <CountUp value={app.rating} decimals={1} lang={lang} />
              <span className={styles.unit}>{t("ratingOutOf")}</span>
            </p>
            <div>
              <Stars value={app.rating} label={t("ratingStars", { n: formatNumber(app.rating, lang, 1) })} />
              <p className={`${styles.hint} mt-2`}>{t("ratingCount", { count: app.ratingCount })}</p>
            </div>
          </div>
        ) : (
          <Empty icon={Star} title={t("ratingNone")} text={published ? t("ratingNoneText") : t("ratingTestingText")} />
        )}
      </div>

      {/* Liefert die Schnittstelle diese Zahlen (noch) gar nicht, erscheint der Block nicht – statt etwas zu behaupten. */}
      {app.downloads === undefined && app.activeDevices === undefined ? null : (
        <dl className={`${styles.metrics} ${styles.divide}`}>
          <div className={styles.metric}>
            <dt className={styles.metricLabel}>{t("downloads.label")}</dt>
            {downloads ? (
              <>
                <dd className={styles.metricValue}>
                  <CountUp value={downloads.last30Days} lang={lang} />
                </dd>
                <dd className={`${styles.hintRow} mt-2`}>
                  {change ? (
                    <Delta
                      trend={change.trend}
                      percent={change.percent}
                      lang={lang}
                      newLabel={common("delta.newLabel")}
                      text={common(`delta.text.${change.trend}`, { percent: change.percent ?? 0 })}
                    />
                  ) : null}
                  {/* Gesamtzahl seit Veröffentlichung hat das Control Center (noch) nicht – dann gar nichts sagen */}
                  {downloads.total !== null ? <span>{t("downloads.total", { n: formatNumber(downloads.total, lang) })}</span> : null}
                </dd>
              </>
            ) : (
              <dd className={styles.metricValue} data-empty="">
                {published ? t("downloads.none") : t("downloads.testing")}
              </dd>
            )}
          </div>
          <div className={styles.metric}>
            <dt className={styles.metricLabel}>{t("devices.label")}</dt>
            {devices ? (
              <>
                <dd className={styles.metricValue}>
                  <span className={styles.unit}>{t("devices.atLeast")} </span>
                  <CountUp value={devices.last30Days} lang={lang} />
                </dd>
                <dd className={styles.metricSub}>{t("devices.week", { n: formatNumber(devices.last7Days, lang) })}</dd>
              </>
            ) : (
              <dd className={styles.metricValue} data-empty="">
                {t("devices.none")}
              </dd>
            )}
          </div>
        </dl>
      )}
      {devices ? <p className={`${styles.hint} mt-3`}>{t("devices.hint")}</p> : null}

      {series.length > 0 ? (
        <div className={styles.divide}>
          <p className={`${styles.cardLabel} mb-4`}>{t("usage.label", { days })}</p>
          <TimeChart
            key={`${app.appId}-${days}`}
            lang={lang}
            size="sm"
            labels={axis.labels}
            ticks={axis.ticks}
            todayIndex={axis.todayIndex}
            series={series}
            legend
            axis={axisFor(...series.map((s) => s.values))}
            alt={charts("usageAlt", { name: app.name, platform: t(`platform.${app.platform}`), days })}
            caption={charts("usageCaption", { name: app.name, platform: t(`platform.${app.platform}`), days })}
            dayHeader={charts("day")}
            noData={common("noData")}
          />
        </div>
      ) : null}

      <Reviews reviews={app.latestReviews ?? []} lang={lang} />

      {app.storeUrl ? (
        <p className={styles.push}>
          <a href={app.storeUrl} target="_blank" rel="noopener noreferrer" className={styles.more}>
            <Download aria-hidden="true" strokeWidth={2} />
            {t(`store.${app.platform}`)}
            <span className="sr-only"> ({common("newTab")})</span>
          </a>
        </p>
      ) : null}
    </Card>
  );
}

