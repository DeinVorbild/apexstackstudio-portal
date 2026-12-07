import { CalendarClock, Globe, Lock, Wrench } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Lang } from "@/lib/langs";
import type { PortalMaintenance } from "@/server/cc/types";
import type { DomainsData } from "./data";
import { dayFull, dayWithWeekday, localDay, minutesBetween, timeOf } from "./dates";
import { daysLeft, expiryTone, type Tone } from "./logic";
import { durationText } from "./text";
import { Card, Empty, Page, PageHead, PartUnavailable, Pill, SectionHead } from "./ui";
import styles from "./read.module.css";

type Window = PortalMaintenance["upcoming"][number] | PortalMaintenance["past"][number];

const STATUS_TONE: Record<Window["status"], Tone | "dark"> = {
  scheduled: "none",
  active: "warn",
  completed: "ok",
  failed: "bad",
};

/** Domeni i održavanje: Ablaufdaten von Domain und Zertifikat mit Resttagen, geplante und vergangene Wartungen. */
export async function DomainsView({ data, lang, now, title }: { data: DomainsData; lang: Lang; now: number; title: string }) {
  const t = await getTranslations("domains");

  return (
    <Page>
      <PageHead title={title} intro={t("intro")} />
      <div className={styles.body}>
        <section aria-labelledby="domeni">
          <SectionHead id="domeni" title={t("list.title")} text={t("list.text")} />
          {!data.domains.ok ? (
            <PartUnavailable />
          ) : data.domains.data.items.length === 0 ? (
            <div className="max-w-[720px]">
              <Card>
                <Empty icon={Globe} title={t("empty.title")} text={t("empty.text")} />
              </Card>
            </div>
          ) : (
            <ul className={styles.grid}>
              {data.domains.data.items.map((domain) => (
                <Card as="li" key={domain.name} className={data.domains.ok && data.domains.data.items.length > 1 ? styles.c6 : ""}>
                  <h3 className="break-all text-site-tile text-site-fg-1">{domain.name}</h3>
                  <ul className={`${styles.list} mt-5`}>
                    <ExpiryRow kind="domain" date={domain.expiresAt} now={now} lang={lang} />
                    <ExpiryRow kind="ssl" date={domain.sslValidTo} now={now} lang={lang} />
                  </ul>
                </Card>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.section} aria-labelledby="odrzavanje">
          <SectionHead id="odrzavanje" title={t("maintenance.title")} text={t("maintenance.text")} />
          {!data.maintenance.ok ? (
            <PartUnavailable />
          ) : (
            <div className={styles.grid}>
              <Card className={styles.c6} label={t("maintenance.upcoming")}>
                {data.maintenance.data.upcoming.length === 0 ? (
                  <Empty icon={CalendarClock} title={t("maintenance.upcomingEmpty")} />
                ) : (
                  <Windows items={data.maintenance.data.upcoming} lang={lang} />
                )}
              </Card>
              <Card className={styles.c6} label={t("maintenance.past")}>
                {data.maintenance.data.past.length === 0 ? (
                  <Empty icon={Wrench} title={t("maintenance.pastEmpty")} />
                ) : (
                  <Windows items={data.maintenance.data.past} lang={lang} />
                )}
              </Card>
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}

async function ExpiryRow({ kind, date, now, lang }: { kind: "domain" | "ssl"; date: string | null; now: number; lang: Lang }) {
  const t = await getTranslations("domains");
  const Icon = kind === "ssl" ? Lock : Globe;
  const left = daysLeft(date, now);
  const day = date ? (/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localDay(date)) : null;
  return (
    <li className={styles.listItem}>
      <div className={`${styles.listMain} flex items-start gap-3`}>
        <span className={styles.emptyIcon} aria-hidden="true">
          <Icon strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <p className={styles.listTitle}>{t(kind)}</p>
          <p className={styles.listSub}>{day ? t(kind === "ssl" ? "validTo" : "expires", { date: dayFull(day, lang) }) : t("unknown")}</p>
        </div>
      </div>
      {left !== null ? (
        <div className={styles.listSide}>
          <Pill tone={expiryTone(left)}>{left > 0 ? t("left", { days: left }) : left === 0 ? t("today") : t("expired", { days: -left })}</Pill>
        </div>
      ) : null}
    </li>
  );
}

async function Windows({ items, lang }: { items: readonly Window[]; lang: Lang }) {
  const t = await getTranslations("domains.maintenance");
  const common = await getTranslations("readCommon");
  return (
    <ol className={styles.list}>
      {items.map((item) => {
        const day = localDay(item.startsAt);
        const sameDay = item.endsAt ? localDay(item.endsAt) === day : true;
        const minutes = item.endsAt ? minutesBetween(item.startsAt, item.endsAt) : null;
        return (
          <li key={`${item.project}-${item.startsAt}`} className={styles.listItem}>
            <div className={styles.listMain}>
              <p className={styles.listTitle}>{item.title ?? t("untitled")}</p>
              <p className={styles.listSub}>
                {item.project} · {day ? dayWithWeekday(day, lang) : ""} ·{" "}
                {item.endsAt && sameDay ? t("range", { from: timeOf(item.startsAt), to: timeOf(item.endsAt) }) : timeOf(item.startsAt)}
                {minutes !== null && minutes > 0 ? ` (${durationText(common, minutes)})` : ""}
              </p>
            </div>
            <div className={styles.listSide}>
              <Pill tone={STATUS_TONE[item.status]} dot={item.status === "active"}>
                {t(`status.${item.status}`)}
              </Pill>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
