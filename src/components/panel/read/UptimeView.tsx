import { Activity, CircleCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CountUp } from "@/components/charts/CountUp";
import { DayStrip, type StripDay } from "@/components/charts/DayStrip";
import { formatMs, formatNumber, formatPercent, formatUptime, uptimeValue } from "@/components/charts/number";
import { SegLinks } from "@/components/charts/SegLinks";
import type { Lang } from "@/lib/langs";
import type { PortalUptime } from "@/server/cc/types";
import { dateTimeShort, dayShort, dayWithWeekday, localDay, timeOf } from "./dates";
import { downtimeMinutes, downtimeOf, incidentViews, uptimeTone, type IncidentView } from "./logic";
import { UPTIME_RANGES, withQuery, type UptimeRange } from "./params";
import { durationText, type CommonT } from "./text";
import { Card, Empty, Page, PageHead, Pill, SectionHead } from "./ui";
import styles from "./read.module.css";

/** Vergleichswerte für die Einordnung: so viel Zeit bedeutet ein Prozentwert im gewählten Zeitraum. */
const REFERENCE = [99.9, 99.5, 99] as const;

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/**
 * Dostupnost: je Website Prozent und Antwortzeit, ein Balken je Tag, die Ausfälle mit Beginn und Dauer
 * (ein laufender Ausfall steht hervorgehoben oben) und eine Einordnung, was die Prozentwerte bedeuten.
 */
export async function UptimeView({
  uptime,
  days,
  lang,
  now,
  title,
  path,
  kinds,
  labels,
}: {
  uptime: PortalUptime;
  /** Art je Monitor-ID (Website oder Technik im Hintergrund); fehlt → alles Website */
  kinds?: Record<string, "website" | "system">;
  /** Anzeigename je Monitor-Name (z. B. Projektname statt Adresse bei der Technik) */
  labels?: Record<string, string>;
  days: UptimeRange;
  lang: Lang;
  now: number;
  title: string;
  /** Adresse dieser Seite – die Umschalter hängen ihre Angaben daran */
  path: string;
}) {
  const t = await getTranslations("uptime");
  const g = await getTranslations("sorted.uptimeGroups");
  const common = await getTranslations("readCommon");
  const incidents = incidentViews(uptime.incidents, now);
  // Websites und Technik im Hintergrund getrennt (leere Gruppe fällt weg)
  const groups = (["website", "system"] as const)
    .map((kind) => ({ kind, monitors: uptime.monitors.filter((m) => (kinds?.[m.id] ?? "website") === kind) }))
    .filter((group) => group.monitors.length > 0);
  const labelOf = (name: string) => labels?.[name] ?? name;
  const ongoing = incidents.filter((i) => i.ongoing);
  const minutesInRange = days * 1440;

  return (
    <Page>
      <PageHead
        title={title}
        intro={t("intro")}
        tools={
          <SegLinks
            label={t("range.label")}
            current={String(days)}
            items={UPTIME_RANGES.map((d) => ({
              key: String(d),
              href: withQuery(path, { dana: d === 30 ? null : d }),
              label: t("range.days", { days: d }),
            }))}
          />
        }
      />

      <div className={styles.body}>
        {uptime.monitors.length === 0 ? (
          <div className="max-w-[720px]">
            <Card>
              <Empty icon={Activity} title={t("empty.title")} text={t("empty.text")} />
            </Card>
          </div>
        ) : (
          <>
            {ongoing.length > 0 ? (
              <div className={`${styles.status} mb-[var(--gap)]`} data-tone="bad" role="status">
                <span className={styles.statusIcon} aria-hidden="true">
                  <Activity strokeWidth={2.25} />
                </span>
                <div className="min-w-0">
                  {ongoing.map((incident) => (
                    <div key={`${incident.monitor}-${incident.startedAt}`}>
                      <p className={styles.statusTitle}>{t("ongoing.title", { name: labelOf(incident.monitor) })}</p>
                      <p className={styles.statusText}>
                        {incident.minutes !== null
                          ? t("ongoing.text", { start: startText(incident.startedAt, lang, now), duration: durationText(common, incident.minutes) })
                          : t("ongoing.textUnknown", { start: startText(incident.startedAt, lang, now) })}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {groups.map((group, gi) => {
              const monitors = group.monitors;
              const names = new Set(monitors.map((m) => m.name));
              const groupIncidents = incidents.filter((i) => names.has(i.monitor));
              const withExplain = gi === 0;
              const grid = (
                <div className={styles.grid}>
                  {monitors.map((monitor) => (
                    <MonitorCard
                      key={monitor.id}
                      monitor={monitor}
                      incidents={incidents}
                      label={labelOf(monitor.name)}
                      heading={groups.length > 1 || group.kind === "system" ? "h3" : "h2"}
                      days={days}
                      lang={lang}
                      common={common}
                    />
                  ))}

                  <Card level={2} className={withExplain ? styles.c7 : ""} label={t("incidents.title")}>
                    {groupIncidents.length === 0 ? (
                      <Empty icon={CircleCheck} title={t("incidents.empty", { days })} text={t("incidents.emptyText")} />
                    ) : (
                      <ol className={styles.list}>
                        {groupIncidents.map((incident) => (
                          <li key={`${incident.monitor}-${incident.startedAt}`} className={styles.listItem} data-ongoing={incident.ongoing ? "" : undefined}>
                            <div className={styles.listMain}>
                              <p className={styles.listTitle}>{labelOf(incident.monitor)}</p>
                              <p className={styles.listSub}>
                                {t("incidents.start", { time: startText(incident.startedAt, lang, now) })}
                                {incident.endedAt ? ` · ${t("incidents.end", { time: endText(incident.startedAt, incident.endedAt, lang) })}` : ""}
                              </p>
                            </div>
                            <div className={styles.listSide}>
                              {incident.ongoing ? (
                                <Pill tone="bad" dot>
                                  {t("incidents.ongoing")}
                                </Pill>
                              ) : null}
                              <span className={styles.listValue}>
                                {incident.minutes !== null ? durationText(common, incident.minutes) : t("incidents.unknown")}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </Card>

                  {withExplain ? (
                  <Card level={2} className={styles.c5} label={t("explain.title")}>
                    <p className={`${styles.prose} mb-4`}>{t("explain.text", { days, minutes: formatNumber(minutesInRange, lang) })}</p>
                    <ul className={styles.explain}>
                      {REFERENCE.map((percent) => (
                        <li key={percent} className={styles.explainRow}>
                          <b>{formatPercent(percent, lang, percent % 1 === 0 ? 0 : 1)}</b>
                          <span>{t("explain.about", { duration: durationText(common, downtimeMinutes(percent, days)) })}</span>
                        </li>
                      ))}
                      {uptime.monitors
                        .filter((m) => m.uptimePercent !== null)
                        .map((m) => {
                          const lost = downtimeMinutes(m.uptimePercent ?? 100, days);
                          return (
                            <li key={m.id} className={styles.explainRow} data-mine="">
                              <span className="min-w-0 break-all">
                                {labelOf(m.name)}: <b>{formatUptime(m.uptimePercent ?? 100, lang)}</b>
                              </span>
                              <span>{lost > 0 ? t("explain.about", { duration: durationText(common, lost) }) : t("explain.none")}</span>
                            </li>
                          );
                        })}
                    </ul>
                  </Card>
                  ) : null}
                </div>
              );
              return groups.length > 1 || group.kind === "system" ? (
                <section key={group.kind} className={gi === 0 ? "" : styles.section} aria-labelledby={`grupa-${group.kind}`}>
                  <SectionHead
                    id={`grupa-${group.kind}`}
                    title={g(group.kind === "website" ? "sites" : "system")}
                    text={group.kind === "system" ? g("systemIntro") : undefined}
                  />
                  {grid}
                </section>
              ) : (
                <div key={group.kind}>{grid}</div>
              );
            })}
          </>
        )}
      </div>
    </Page>
  );
}

/** Beginn: heute nur die Uhrzeit mit „heute“, sonst Datum und Uhrzeit */
function startText(startedAt: string, lang: Lang, now: number): string {
  return localDay(startedAt) === localDay(now) ? timeOf(startedAt) : dateTimeShort(startedAt, lang);
}

/** Ende: am selben Tag nur die Uhrzeit */
function endText(startedAt: string, endedAt: string, lang: Lang): string {
  return localDay(startedAt) === localDay(endedAt) ? timeOf(endedAt) : dateTimeShort(endedAt, lang);
}

async function MonitorCard({
  monitor,
  incidents,
  label,
  heading = "h2",
  days,
  lang,
  common,
}: {
  monitor: PortalUptime["monitors"][number];
  incidents: IncidentView[];
  /** Anzeigename (Projektname bei der Technik im Hintergrund, sonst die Adresse) */
  label: string;
  /** unter einer Gruppenüberschrift eine Stufe tiefer */
  heading?: "h2" | "h3";
  days: UptimeRange;
  lang: Lang;
  common: CommonT;
}) {
  const t = await getTranslations("uptime");
  const Heading = heading;
  const down = incidents.some((i) => i.ongoing && i.monitor === monitor.name);
  const lost = downtimeOf(incidents, monitor.name);
  const shown = monitor.uptimePercent === null ? null : uptimeValue(monitor.uptimePercent);
  const strip: StripDay[] = monitor.daily.map((d) => {
    const tone = uptimeTone(d.uptimePercent);
    const minutes = d.uptimePercent === null ? null : downtimeMinutes(d.uptimePercent, 1);
    return {
      label: dayWithWeekday(d.day, lang),
      tone,
      text:
        d.uptimePercent === null || minutes === null
          ? common("noData")
          : minutes === 0 && tone === "ok"
            ? t("strip.full", { percent: formatUptime(d.uptimePercent, lang) })
            : t("strip.partial", { percent: formatUptime(d.uptimePercent, lang), duration: durationText(common, Math.max(1, minutes)) }),
    };
  });
  const first = monitor.daily[0]?.day;
  const last = monitor.daily[monitor.daily.length - 1]?.day;
  const host = hostOf(monitor.url);

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <Heading className="break-words text-site-tile text-site-fg-1">{label}</Heading>
          {host && host !== label ? <p className="mt-1 break-all text-site-small text-site-fg-2">{host}</p> : null}
        </div>
        {down ? (
          <Pill tone="bad" dot>
            {t("monitor.down")}
          </Pill>
        ) : monitor.uptimePercent === null ? (
          // ohne Messung behauptet die Seite nichts
          <Pill tone="none">{common("noData")}</Pill>
        ) : (
          <Pill tone="ok" dot>
            {t("monitor.up")}
          </Pill>
        )}
      </div>

      <dl className={`${styles.metrics} mt-6`} data-cols="3">
        <div className={styles.metric}>
          <dt className={styles.metricLabel}>{t("monitor.uptime", { days })}</dt>
          {shown ? (
            <dd className={styles.num}>
              <CountUp value={shown.value} decimals={shown.decimals} lang={lang} />
              <span className={styles.unit}>%</span>
            </dd>
          ) : (
            <dd className={styles.metricValue} data-empty="">
              {common("noData")}
            </dd>
          )}
        </div>
        <div className={styles.metric}>
          <dt className={styles.metricLabel}>{t("monitor.latency")}</dt>
          {monitor.avgLatencyMs !== null ? (
            <dd className={styles.metricValue}>{formatMs(monitor.avgLatencyMs, lang)}</dd>
          ) : (
            <dd className={styles.metricValue} data-empty="">
              {common("noData")}
            </dd>
          )}
          <dd className={styles.metricSub}>{t("monitor.latencyHint")}</dd>
        </div>
        <div className={styles.metric}>
          <dt className={styles.metricLabel}>{t("monitor.incidents")}</dt>
          <dd className={styles.metricValue}>{t("monitor.incidentsValue", { count: lost.count })}</dd>
          {lost.count > 0 ? <dd className={styles.metricSub}>{t("monitor.incidentsTotal", { duration: durationText(common, lost.minutes) })}</dd> : null}
        </div>
      </dl>

      {strip.length > 0 && first && last ? (
        <div className="mt-7">
          <DayStrip
            key={`${monitor.id}-${days}`}
            days={strip}
            alt={t("strip.alt", { name: label, days })}
            caption={t("strip.caption", { name: label, days })}
            dayHeader={t("strip.day")}
            valueHeader={t("strip.value")}
            from={dayShort(first, lang)}
            to={dayShort(last, lang)}
          />
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-site-small text-site-fg-2">
            {(["ok", "warn", "bad", "none"] as const).map((tone) => (
              <li key={tone} className="inline-flex items-center gap-2">
                <span className={styles.legendKey} data-tone={tone} aria-hidden="true" />
                {t(`legend.${tone}`)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
