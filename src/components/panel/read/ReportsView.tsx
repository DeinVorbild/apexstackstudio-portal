import { CircleCheck, FileText, Globe, Lock, Smartphone, Star } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CountUp } from "@/components/charts/CountUp";
import { ScoreRing } from "@/components/charts/Marks";
import { formatMs, formatNumber, formatPercent, formatUptime, uptimeValue } from "@/components/charts/number";
import { SegLinks } from "@/components/charts/SegLinks";
import { LANGS, langName, type Lang } from "@/lib/langs";
import type { PortalReport } from "@/server/cc/types";
import type { ReportsData } from "./data";
import { dateOf, dateTimeShort, dayFull, dayWithWeekday, localDay, monthName, monthTitle, timeOf } from "./dates";
import { DownloadPdf } from "./DownloadPdf";
import { scoreTone } from "./logic";
import { withQuery } from "./params";
import { readReport, type ReportView } from "./report";
import { durationText } from "./text";
import { Card, Empty, Page, PageHead, PartUnavailable, Pill, SectionHead } from "./ui";
import styles from "./read.module.css";

type Ok = Extract<ReportsData, { state: "ok" }>;

const sum = (values: Array<number | null>): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};

/**
 * Izvještaji: Monat wählen, den Bericht ansehen, als PDF herunterladen. Der Bericht kommt als offenes
 * JSON (report.ts liest nur Bekanntes, Feld für Feld); was fehlt, erscheint nicht – nie als 0.
 */
export async function ReportsView({ data, lang, title, path }: { data: Ok; lang: Lang; title: string; path: string }) {
  const t = await getTranslations("reports");
  const { months, month } = data;
  // Monate nach Jahren gruppiert, neueste zuerst
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];
  const pdf = (l: Lang) => withQuery(`/api/reports/${month}/pdf`, { lang: l });

  return (
    <Page>
      <PageHead title={title} intro={t("intro")} />
      <div className={styles.grid}>
        <Card level={2} label={t("months.label")}>
          <div className="grid gap-4">
            {years.map((year) => (
              <div key={year} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <p className="w-12 shrink-0 font-semibold tabular-nums text-site-fg-2">{year}</p>
                <SegLinks
                  variant="pills"
                  label={t("months.year", { year })}
                  current={month}
                  items={months
                    .filter((m) => m.startsWith(year))
                    .map((m) => ({
                      key: m,
                      href: withQuery(path, { mjesec: m === months[0] ? null : m }),
                      label: monthName(m, lang),
                      title: monthTitle(m, lang),
                    }))}
                />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className={`${styles.body} ${styles.section}`}>
        <SectionHead
          id="izvjestaj"
          title={monthTitle(month, lang)}
          text={t("pdf.hint")}
          action={
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <DownloadPdf
                href={pdf(lang)}
                fileName={`izvjestaj-${month}.pdf`}
                label={t("pdf.download")}
                busyLabel={t("pdf.loading")}
                errors={{ notFound: t("pdf.notFound"), later: t("pdf.later") }}
              />
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-site-small text-site-fg-2">
                <span>{t("pdf.other")}</span>
                {LANGS.filter((l) => l !== lang).map((l) => (
                  <a key={l} href={pdf(l)} download={`izvjestaj-${month}-${l}.pdf`} className="site-prose-link inline-flex min-h-8 items-center" lang={l === "me" ? "sr-Latn-ME" : l}>
                    {langName(l)}
                  </a>
                ))}
              </p>
            </div>
          }
        />
        {data.report.ok ? <Report raw={data.report.data} month={month} lang={lang} /> : <PartUnavailable />}
      </div>
    </Page>
  );
}

async function Report({ raw, month, lang }: { raw: PortalReport; month: string; lang: Lang }) {
  const t = await getTranslations("reports");
  const common = await getTranslations("readCommon");
  const report: ReportView = readReport(raw);
  const pageViews = sum(report.traffic.map((x) => x.pageViews));
  const blocked = sum(report.traffic.map((x) => x.mitigated));
  const shown = report.overallUptimePercent === null ? null : uptimeValue(report.overallUptimePercent);
  const hasIncidentInfo = report.monitors.length > 0 || report.incidents.length > 0 || report.downtimeMinutes !== null;

  if (!report.hasDetails) {
    return (
      <div className={styles.grid}>
        <Card>
          <Empty icon={FileText} title={t("thin.title")} text={t("thin.text")} />
          {report.projects.length > 0 ? (
            <div className={styles.divide}>
              <p className={styles.cardLabel}>{t("projects")}</p>
              <ul className={`${styles.facts} mt-3`}>
                {report.projects.map((p) => (
                  <li key={p.name} className={styles.fact}>
                    <b>{p.name}</b>
                    {p.domain ? <span className="break-all">{p.domain}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </div>
    );
  }

  return (
    <div className={styles.grid}>
      {shown ? (
        <Card className={styles.c3} label={t("summary.uptime")}>
          <p className={styles.num}>
            <CountUp value={shown.value} decimals={shown.decimals} lang={lang} />
            <span className={styles.unit}>%</span>
          </p>
          <p className={`${styles.hint} ${styles.push}`}>{t("summary.uptimeHint")}</p>
        </Card>
      ) : null}
      {hasIncidentInfo ? (
        <Card className={styles.c3} label={t("summary.incidents")}>
          <p className={styles.num}>
            <CountUp value={report.incidents.length} lang={lang} />
          </p>
          <p className={`${styles.hint} ${styles.push}`}>
            {report.incidents.length === 0
              ? t("summary.incidentsNone")
              : report.downtimeMinutes !== null
                ? t("summary.incidentsTotal", { duration: durationText(common, report.downtimeMinutes) })
                : t("summary.incidentsUnknown")}
          </p>
        </Card>
      ) : null}
      {pageViews !== null ? (
        <Card className={styles.c3} label={t("summary.pageViews")}>
          <p className={styles.num}>
            <CountUp value={pageViews} lang={lang} />
          </p>
          <p className={`${styles.hint} ${styles.push}`}>{t("summary.pageViewsHint")}</p>
        </Card>
      ) : null}
      {blocked !== null ? (
        <Card className={styles.c3} label={t("summary.blocked")}>
          <p className={styles.num}>
            <CountUp value={blocked} lang={lang} />
          </p>
          <p className={`${styles.hint} ${styles.push}`}>{t("summary.blockedHint")}</p>
        </Card>
      ) : null}

      {report.monitors.length > 0 ? (
        <Card label={t("uptime.title")}>
          <div className={styles.tableWrap}>
            <table className={styles.table} role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">{t("uptime.site")}</th>
                  <th scope="col" role="columnheader">{t("uptime.percent")}</th>
                  <th scope="col" role="columnheader">{t("uptime.latency")}</th>
                  <th scope="col" role="columnheader">{t("uptime.incidents")}</th>
                  <th scope="col" role="columnheader">{t("uptime.downtime")}</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {report.monitors.map((m) => (
                  <tr key={m.name} role="row">
                    <th scope="row" role="rowheader">{m.name}</th>
                    <td role="cell" data-label={t("uptime.percent")}>{m.uptimePercent !== null ? formatUptime(m.uptimePercent, lang) : <span className={styles.muted}>{common("noData")}</span>}</td>
                    <td role="cell" data-label={t("uptime.latency")}>{m.avgLatencyMs !== null ? formatMs(m.avgLatencyMs, lang) : <span className={styles.muted}>{common("noData")}</span>}</td>
                    <td role="cell" data-label={t("uptime.incidents")}>{m.incidents !== null ? formatNumber(m.incidents, lang) : <span className={styles.muted}>{common("noData")}</span>}</td>
                    <td role="cell" data-label={t("uptime.downtime")}>
                      {m.downtimeMinutes === null ? (
                        <span className={styles.muted}>{common("noData")}</span>
                      ) : m.downtimeMinutes > 0 ? (
                        durationText(common, m.downtimeMinutes)
                      ) : (
                        t("uptime.none")
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {hasIncidentInfo ? (
        <Card className={styles.c6} label={t("incidents.title")}>
          {report.incidents.length === 0 ? (
            <Empty icon={CircleCheck} title={t("incidents.empty")} />
          ) : (
            <ol className={styles.list}>
              {report.incidents.map((i) => (
                <li key={`${i.monitor}-${i.startedAt}`} className={styles.listItem}>
                  <div className={styles.listMain}>
                    <p className={styles.listTitle}>{i.monitor}</p>
                    <p className={styles.listSub}>
                      {t("incidents.start", { time: dateTimeShort(i.startedAt, lang) })}
                      {i.endedAt ? ` · ${t("incidents.end", { time: localDay(i.endedAt) === localDay(i.startedAt) ? timeOf(i.endedAt) : dateTimeShort(i.endedAt, lang) })}` : ` · ${t("incidents.open")}`}
                    </p>
                  </div>
                  <div className={styles.listSide}>
                    <span className={styles.listValue}>{i.minutes !== null ? durationText(common, i.minutes) : t("incidents.unknown")}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      ) : null}

      {report.maintenance.length > 0 ? (
        <Card className={styles.c6} label={t("maintenance.title")}>
          <ol className={styles.list}>
            {report.maintenance.map((w) => {
              const day = localDay(w.startsAt);
              const known = w.status === "completed" || w.status === "failed" || w.status === "scheduled" || w.status === "active" ? w.status : null;
              return (
                <li key={`${w.project}-${w.startsAt}`} className={styles.listItem}>
                  <div className={styles.listMain}>
                    <p className={styles.listTitle}>{w.title ?? t("maintenance.untitled")}</p>
                    <p className={styles.listSub}>
                      {w.project} · {day ? dayWithWeekday(day, lang) : ""} · {timeOf(w.startsAt)}
                      {w.endsAt && localDay(w.endsAt) === day ? `–${timeOf(w.endsAt)}` : ""}
                    </p>
                  </div>
                  {known ? (
                    <div className={styles.listSide}>
                      <Pill tone={known === "completed" ? "ok" : known === "failed" ? "bad" : known === "active" ? "warn" : "none"}>{t(`maintenance.status.${known}`)}</Pill>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </Card>
      ) : null}

      {report.traffic.length > 0 ? (
        <Card label={t("traffic.title")}>
          <div className={styles.tableWrap}>
            <table className={styles.table} role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">{t("traffic.domain")}</th>
                  <th scope="col" role="columnheader">{t("traffic.pageViews")}</th>
                  <th scope="col" role="columnheader">{t("traffic.uniques")}</th>
                  <th scope="col" role="columnheader">{t("traffic.requests")}</th>
                  <th scope="col" role="columnheader">{t("traffic.blocked")}</th>
                  <th scope="col" role="columnheader">{t("traffic.cached")}</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {report.traffic.map((x) => (
                  <tr key={x.domain} role="row">
                    <th scope="row" role="rowheader">{x.domain}</th>
                    {(
                      [
                        ["pageViews", x.pageViews],
                        ["uniques", x.uniques],
                        ["requests", x.requests],
                        ["blocked", x.mitigated],
                      ] as const
                    ).map(([key, v]) => (
                      <td key={key} role="cell" data-label={t(`traffic.${key}`)}>
                        {v !== null ? formatNumber(v, lang) : <span className={styles.muted}>{common("noData")}</span>}
                      </td>
                    ))}
                    <td role="cell" data-label={t("traffic.cached")}>{x.cachedPercent !== null ? formatPercent(x.cachedPercent, lang) : <span className={styles.muted}>{common("noData")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`${styles.hint} mt-5`}>{t("traffic.hint")}</p>
        </Card>
      ) : null}

      {report.speed.length > 0 ? (
        <Card label={t("speed.title")}>
          <ul className="grid gap-6">
            {report.speed.map((s) => (
              <li key={s.name}>
                <p className="font-semibold leading-snug">{s.name}</p>
                <ul className={`${styles.scores} mt-3`}>
                  {(
                    [
                      ["performance", s.performance],
                      ["seo", s.seo],
                      ["accessibility", s.accessibility],
                      ["bestPractices", s.bestPractices],
                    ] as const
                  ).map(([key, score]) =>
                    score !== null ? (
                      <li key={key} className={styles.score}>
                        <ScoreRing score={score} tone={scoreTone(score)}>
                          {formatNumber(Math.round(score), lang)}
                        </ScoreRing>
                        <p>{t(`speed.${key}`)}</p>
                      </li>
                    ) : null,
                  )}
                </ul>
                <p className={`${styles.hint} mt-3`}>
                  {s.lcpMs !== null ? `${t("speed.lcp", { time: formatMs(s.lcpMs, lang) })} · ` : ""}
                  {s.measuredAt ? t("speed.measured", { date: dateOf(s.measuredAt, lang) }) : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {report.apps.length > 0 ? (
        <Card className={styles.c6} label={t("apps.title")}>
          <ul className={styles.list}>
            {report.apps.map((a) => (
              <li key={`${a.name}-${a.platform}`} className={styles.listItem}>
                <div className={`${styles.listMain} flex items-start gap-3`}>
                  <span className={styles.emptyIcon} aria-hidden="true">
                    <Smartphone strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0">
                    <p className={styles.listTitle}>
                      {a.name}
                      {a.platform === "ios" || a.platform === "android" ? ` · ${t(`apps.${a.platform}`)}` : ""}
                    </p>
                    <p className={styles.listSub}>
                      {a.version ? t("apps.version", { version: a.version }) : t("apps.versionNone")}
                      {a.reviews !== null ? ` · ${t("apps.reviews", { count: a.reviews })}` : ""}
                    </p>
                  </div>
                </div>
                {a.avgRating !== null ? (
                  <div className={styles.listSide}>
                    <span className={`${styles.listValue} inline-flex items-center gap-1.5`}>
                      <Star aria-hidden="true" className="h-4 w-4 fill-site-accent text-site-accent" strokeWidth={0} />
                      {formatNumber(a.avgRating, lang, 1)}
                    </span>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {report.domains.length > 0 ? (
        <Card className={styles.c6} label={t("domains.title")}>
          <ul className={styles.list}>
            {report.domains.map((d) => {
              const expires = d.expiresAt ? localDay(d.expiresAt) : null;
              const ssl = d.sslValidTo ? localDay(d.sslValidTo) : null;
              return (
                <li key={d.name} className={styles.listItem}>
                  <div className={styles.listMain}>
                    <p className={styles.listTitle}>{d.name}</p>
                    <p className={`${styles.listSub} flex flex-wrap gap-x-4 gap-y-1`}>
                      <span className="inline-flex items-center gap-1.5">
                        <Globe aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        {expires ? t("domains.expires", { date: dayFull(expires, lang) }) : t("domains.unknown")}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Lock aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        {ssl ? t("domains.ssl", { date: dayFull(ssl, lang) }) : t("domains.sslUnknown")}
                      </span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {report.projects.length > 0 ? (
        <Card label={t("projects")}>
          <ul className={styles.facts}>
            {report.projects.map((p) => (
              <li key={p.name} className={styles.fact}>
                <b>{p.name}</b>
                {p.domain ? <span className="break-all">{p.domain}</span> : null}
              </li>
            ))}
          </ul>
          {report.month === month && report.periodStart && report.periodEnd ? (
            <p className={`${styles.hint} mt-4`}>{t("period", { from: dateOf(report.periodStart, lang), to: dateOf(new Date(Date.parse(report.periodEnd) - 1).toISOString(), lang) })}</p>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

/** Noch kein Monatsbericht vorhanden. */
export async function ReportsEmpty({ title }: { title: string }) {
  const t = await getTranslations("reports");
  return (
    <Page>
      <PageHead title={title} intro={t("intro")} />
      <div className="max-w-[720px]">
        <Card>
          <Empty icon={FileText} title={t("empty.title")} text={t("empty.text")} />
        </Card>
      </div>
    </Page>
  );
}
