import {
  ArrowRight,
  ArrowUpRight,
  Box,
  CalendarClock,
  ChartColumn,
  Check,
  CircleCheck,
  FileText,
  FolderOpen,
  Globe,
  Info,
  Lock,
  MessageCircle,
  Plus,
  ReceiptText,
  Server,
  Smartphone,
  Star,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { CountUp } from "@/components/charts/CountUp";
import { formatMoney, formatNumber, formatUptime, uptimeValue } from "@/components/charts/number";
import { Sparkline } from "@/components/charts/Sparkline";
import { Link } from "@/components/Link";
import { firstName } from "@/lib/format";
import type { Lang } from "@/lib/langs";
import type {
  PortalApp,
  PortalFeatures,
  PortalOverview,
  PortalProject,
  PortalWebsites,
  ProjectType,
} from "@/server/cc/types";
import type { OverviewData } from "./data";
import { AppGroupTile, InternalAppTile, SystemList } from "./OverviewSorted";
import { groupApps, projectArea, projectName, systemInfo } from "./sort";
import { dateOf, dayFull, dayShort, dayWithWeekday, daysBetween, localDay, minutesBetween, timeOf } from "./dates";
import {
  downtimeMinutes,
  expiryTone,
  visitorsSummary,
  visitsPerDay,
  waitingItems,
  type WaitingKind,
} from "./logic";
import { STAGE_STEPS, Steps, stepNumber } from "./Steps";
import { daysText, durationText } from "./text";
import { Card, Delta, Empty, MoreLink, Note, Page, PageHead, PartUnavailable, Pill, SectionHead, Unavailable } from "./ui";
import styles from "./read.module.css";

type Kind = "website" | "app" | "webApp" | "system" | "other";

export function projectKind(type: ProjectType): Kind {
  if (type === "website") return "website";
  if (type === "ios_app" || type === "android_app") return "app";
  if (type === "web_app") return "webApp";
  if (type === "api" || type === "database" || type === "software") return "system";
  return "other";
}

export const KIND_ICON: Record<Kind, LucideIcon> = { website: Globe, app: Smartphone, webApp: Globe, system: Server, other: Box };

const WAITING_ICON: Record<WaitingKind, LucideIcon> = { offers: FileText, approvals: CircleCheck, messages: MessageCircle };

/**
 * Pregled: Begrüßung, Ampel, „Čeka na tebe“, Kennzahlen, Projekte, Rechnungen und Termine.
 * Alle Daten kommen fertig geladen herein (`data`); die Ansicht rechnet nichts nach, was die
 * Schnittstelle nicht liefert, und zeigt `null` nie als 0.
 */
export async function OverviewView({
  user,
  features,
  data,
  now,
}: {
  user: { name: string; customerName: string; language: Lang };
  features: PortalFeatures | null;
  data: OverviewData;
  now: number;
}) {
  const lang = user.language;
  const home = await getTranslations("home");
  const t = await getTranslations("overview");
  const overview = data.overview.ok ? data.overview.data : null;
  const waiting = overview ? waitingItems(overview, features) : [];

  return (
    <Page>
      <PageHead eyebrow={user.customerName} title={home("greeting", { name: firstName(user.name) })} intro={home("lead")} />

      <div className={styles.body}>
        {overview ? (
          <StatusBanner overview={overview} features={features} systemDown={systemDownList(data)} lang={lang} now={now} />
        ) : (
          <Unavailable retryHref="/" />
        )}

        {/* Schnellknöpfe (Wunsch Leo, 24.11.2026): Änderung anfragen, Fehler melden, schreiben – mit zwei Tipps,
            damit Kunden das Panel statt WhatsApp nehmen. Nur Bereiche, die es für diesen Kunden gibt. */}
        {features && (features.requests || features.issues || features.chat) ? (
          <nav aria-label={t("quick.label")} className="mt-[var(--gap)] flex flex-wrap gap-3" data-quick>
            {features.requests ? (
              <Link href="/dodaci" className={buttonClasses("primary", "md")}>
                <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
                {t("quick.request")}
              </Link>
            ) : null}
            {features.issues ? (
              <Link href="/greske" className={buttonClasses("secondary", "md")}>
                <Wrench aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                {t("quick.issue")}
              </Link>
            ) : null}
            {features.chat ? (
              <Link href="/poruke" className={buttonClasses("secondary", "md")}>
                <MessageCircle aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                {t("quick.message")}
              </Link>
            ) : null}
          </nav>
        ) : null}

        {waiting.length > 0 ? (
          <section aria-labelledby="ceka" className="mt-[var(--gap)]">
            <Card tone="accent">
              <h2 id="ceka" className={styles.cardLabel}>
                {t("waiting.title")}
              </h2>
              <ul className={`${styles.waiting} mt-4`}>
                {waiting.map((item) => {
                  const Icon = WAITING_ICON[item.kind];
                  return (
                    <li key={item.kind}>
                      <Link href={item.href} className={styles.waitingItem}>
                        <span className={styles.waitingCount}>{formatNumber(item.count, lang)}</span>
                        <span className={styles.waitingText}>
                          {t(`waiting.${item.kind}.text`, { count: item.count })}
                          <small>{t(`waiting.${item.kind}.hint`)}</small>
                        </span>
                        <span className={styles.waitingArrow} aria-hidden="true">
                          <Icon strokeWidth={1.75} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ) : null}

        {overview ? <Numbers overview={overview} features={features} data={data} lang={lang} /> : null}

        {!data.projects.ok ? (
          <section aria-labelledby="projekti" className={styles.section}>
            <SectionHead id="projekti" title={home("projects")} />
            <PartUnavailable />
          </section>
        ) : data.projects.data.items.length === 0 ? (
          <section aria-labelledby="projekti" className={styles.section}>
            <SectionHead id="projekti" title={home("projects")} />
            <div className="max-w-[720px]">
              <Empty icon={FolderOpen} title={home("empty.title")} text={home("empty.text")} />
            </div>
          </section>
        ) : (
          <ProjectAreas data={data} features={features} lang={lang} />
        )}

        {overview ? <Dates overview={overview} features={features} lang={lang} now={now} /> : null}
      </div>
    </Page>
  );
}

// ---- Projekte nach Art: Sajtovi · Aplikacije · Sistem u pozadini ---------------------------------

async function ProjectAreas({ data, features, lang }: { data: OverviewData; features: PortalFeatures | null; lang: Lang }) {
  const t = await getTranslations("sorted.sections");
  const items = data.projects.ok ? data.projects.data.items : [];
  const apps = data.apps?.ok ? data.apps.data.items : [];
  const sites = items.filter((p) => projectArea(p.type) === "sites");
  const allGroups = groupApps(items, apps);
  const groups = allGroups.filter((g) => !g.internal);
  const internal = allGroups.filter((g) => g.internal);
  const system = items.filter((p) => projectArea(p.type) === "system");
  const uptime = data.uptime?.ok ? data.uptime.data : null;

  return (
    <>
      {sites.length > 0 ? (
        <section aria-labelledby="sajtovi" className={styles.section}>
          <SectionHead id="sajtovi" title={t("sites")} />
          <ul className={styles.grid}>
            {sites.map((project) => (
              <ProjectTile
                key={project.id}
                project={project}
                websites={data.websites?.ok ? data.websites.data.items.filter((w) => w.projectId === project.id) : []}
                apps={apps.filter((a) => a.projectId === project.id)}
                lang={lang}
                single={sites.length === 1}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {groups.length > 0 ? (
        <section aria-labelledby="aplikacije" className={styles.section}>
          <SectionHead id="aplikacije" title={t("apps")} />
          {data.apps && !data.apps.ok ? <PartUnavailable /> : null}
          <ul className={styles.grid}>
            {groups.map((group) => (
              <AppGroupTile key={group.key} group={group} lang={lang} appsPage={Boolean(features?.apps)} single={groups.length === 1} />
            ))}
          </ul>
        </section>
      ) : null}

      {internal.length > 0 ? (
        <section aria-labelledby="interne" className={styles.section}>
          <SectionHead id="interne" title={t("internal")} text={t("internalIntro")} />
          <ul className={styles.grid}>
            {internal.map((group) => (
              <InternalAppTile key={group.key} group={group} lang={lang} single={internal.length === 1} />
            ))}
          </ul>
        </section>
      ) : null}

      {system.length > 0 ? (
        <section aria-labelledby="sistem" className={styles.section}>
          <SectionHead id="sistem" title={t("system")} text={t("systemIntro")} />
          <SystemList
            projects={system}
            uptime={uptime}
            phone={allGroups.length > 0}
            browser={sites.length > 0}
            lang={lang}
          />
        </section>
      ) : null}
    </>
  );
}

// ---- Ampel --------------------------------------------------------------------------------------

/** Gestörte Technik im Hintergrund (API, Datenbank …) – das Control Center rechnet sie nicht in `overview.status` ein. */
function systemDownList(data: OverviewData): Array<{ name: string; since: string | null }> {
  if (!data.projects.ok || !data.uptime?.ok) return [];
  const uptime = data.uptime.data;
  return data.projects.data.items
    .filter((p) => projectArea(p.type) === "system")
    .map((p) => ({ project: p, info: systemInfo(p, uptime) }))
    .filter((x) => x.info.status === "down")
    .map((x) => ({ name: projectName(x.project), since: x.info.last?.endedAt === null ? x.info.last.startedAt : null }));
}

async function StatusBanner({
  overview,
  features,
  systemDown,
  lang,
  now,
}: {
  overview: PortalOverview;
  features: PortalFeatures | null;
  systemDown: Array<{ name: string; since: string | null }>;
  lang: Lang;
  now: number;
}) {
  const t = await getTranslations("overview.status");
  const common = await getTranslations("readCommon");
  const sitesDown = overview.status === "down";
  const tone = sitesDown || systemDown.length > 0 ? "bad" : overview.status === "warning" ? "warn" : "ok";
  const Icon = tone === "ok" ? Check : TriangleAlert;
  const bold = (chunks: React.ReactNode) => <strong>{chunks}</strong>;
  const down = overview.websites.down;
  const expiry = overview.nextExpiry;

  return (
    <section className={styles.status} data-tone={tone} aria-labelledby="stanje">
      <span className={styles.statusIcon} aria-hidden="true">
        <Icon strokeWidth={2.5} />
      </span>
      <div className="min-w-0">
        <h2 id="stanje" className={styles.statusTitle}>
          {tone === "bad"
            ? sitesDown
              ? t("down.title", { count: Math.max(1, down.length) })
              : t("down.systemTitle", { count: systemDown.length })
            : tone === "warn"
              ? t("warning.title")
              : t("ok.title")}
        </h2>
        {tone === "bad" ? (
          <>
            {(sitesDown ? down : []).map((site) => {
              const minutes = site.since ? minutesBetween(site.since, now) : null;
              return (
                <p key={site.name} className={styles.statusText}>
                  {site.since && minutes !== null
                    ? t.rich("down.since", {
                        name: site.name,
                        time: localDay(site.since) === localDay(now) ? timeOf(site.since) : `${dayShort(localDay(site.since) ?? "", lang)}, ${timeOf(site.since)}`,
                        duration: durationText(common, minutes),
                        b: bold,
                      })
                    : t.rich("down.unknownSince", { name: site.name, b: bold })}
                </p>
              );
            })}
            {systemDown.map((sys) => {
              const minutes = sys.since ? minutesBetween(sys.since, now) : null;
              return (
                <p key={`sys-${sys.name}`} className={styles.statusText}>
                  {sys.since && minutes !== null
                    ? t.rich("down.systemSince", {
                        name: sys.name,
                        time: localDay(sys.since) === localDay(now) ? timeOf(sys.since) : `${dayShort(localDay(sys.since) ?? "", lang)}, ${timeOf(sys.since)}`,
                        duration: durationText(common, minutes),
                        b: bold,
                      })
                    : t.rich("down.systemUnknownSince", { name: sys.name, b: bold })}
                </p>
              );
            })}
            <p className={styles.statusText}>{t("down.working")}</p>
          </>
        ) : tone === "warn" ? (
          <p className={styles.statusText}>
            {expiry
              ? t.rich(expiry.kind === "ssl" ? "warning.ssl" : "warning.domain", {
                  name: expiry.name,
                  when: daysText(common, expiry.days),
                  date: dayFull(expiry.date, lang),
                  b: bold,
                })
              : t("warning.generic")}
          </p>
        ) : (
          <p className={styles.statusText}>
            {overview.websites.total > 0 ? t("ok.sites", { count: overview.websites.total }) : t("ok.none")}
          </p>
        )}
      </div>
      <div className={styles.statusSide}>
        <span>{t("asOf", { time: timeOf(overview.asOf) })}</span>
        {features?.uptime ? <MoreLink href="/dostupnost">{t("link")}</MoreLink> : null}
      </div>
    </section>
  );
}

// ---- Kennzahlen ---------------------------------------------------------------------------------

async function Numbers({
  overview,
  features,
  data,
  lang,
}: {
  overview: PortalOverview;
  features: PortalFeatures | null;
  data: OverviewData;
  lang: Lang;
}) {
  const t = await getTranslations("overview.numbers");
  const common = await getTranslations("readCommon");
  const visitors = visitorsSummary(overview.visitors);
  const uptime = overview.uptime30dPercent;
  const showUptime = uptime !== null || Boolean(features?.uptime);
  const showVisitorsOff = visitors.state === "off" && Boolean(features?.websites);
  if (visitors.state === "off" && !showVisitorsOff && !showUptime) return null;

  // ohne den laufenden Tag: Er ist erst zum Teil gezählt und sähe wie ein Einbruch aus
  const spark = data.visitors?.ok ? visitsPerDay(data.visitors.data).slice(0, -1).map((d) => d.visits) : [];
  const visitorsHref = features?.visitors ? "/posjete" : null;
  const shown = uptime === null ? null : uptimeValue(uptime);
  const lost = uptime === null ? null : downtimeMinutes(uptime, 30);

  return (
    <section aria-labelledby="brojke" className={styles.section}>
      <SectionHead id="brojke" title={t("title")} text={visitors.state === "on" ? t("intro") : undefined} />
      <div className={styles.grid}>
        {visitors.state === "on" ? (
          <>
            <Card className={`${styles.c3} ${styles.tile}`} label={t("today.label")} aside={<TileArrow href={visitorsHref} label={t("open.visitors")} />}>
              <p className={styles.num}>
                <CountUp value={visitors.today} lang={lang} />
              </p>
              <p className={`${styles.hint} ${styles.push}`}>{t("today.hint")}</p>
            </Card>
            <Card className={`${styles.c3} ${styles.tile}`} label={t("week.label")} aside={<TileArrow href={visitorsHref} label={t("open.visitors")} repeat />}>
              <p className={styles.num}>
                <CountUp value={visitors.last7Days} lang={lang} />
              </p>
              <p className={`${styles.hintRow} ${styles.push}`}>
                <Delta
                  trend={visitors.change.trend}
                  percent={visitors.change.percent}
                  lang={lang}
                  newLabel={common("delta.newLabel")}
                  text={common(`delta.text.${visitors.change.trend}`, { percent: visitors.change.percent ?? 0 })}
                />
                <span>{t("week.versus")}</span>
              </p>
            </Card>
            <Card className={`${styles.c3} ${styles.tile}`} label={t("month.label")} aside={<TileArrow href={visitorsHref} label={t("open.visitors")} repeat />}>
              <p className={styles.num}>
                <CountUp value={visitors.last30Days} lang={lang} />
              </p>
              {spark.length > 1 ? (
                <div className={styles.push}>
                  <Sparkline values={spark} className={styles.tileSpark} />
                </div>
              ) : (
                <p className={`${styles.hint} ${styles.push}`}>{t("month.hint")}</p>
              )}
            </Card>
          </>
        ) : showVisitorsOff ? (
          <Card className={showUptime ? styles.c9 : ""} label={t("off.label")}>
            <Empty icon={ChartColumn} title={t("off.title")} text={t("off.text")} />
          </Card>
        ) : null}

        {showUptime ? (
          <Card
            className={`${styles.c3} ${styles.tile}`}
            label={t("uptime.label")}
            aside={<TileArrow href={features?.uptime ? "/dostupnost" : null} label={t("open.uptime")} />}
          >
            {shown && lost !== null ? (
              <>
                <p className={styles.num}>
                  <CountUp value={shown.value} decimals={shown.decimals} lang={lang} />
                  <span className={styles.unit}>%</span>
                </p>
                <p className={`${styles.hint} ${styles.push}`}>{lost > 0 ? t("uptime.lost", { duration: durationText(common, lost) }) : t("uptime.full")}</p>
              </>
            ) : (
              <p className={`${styles.hint} mt-0`}>{t("uptime.none")}</p>
            )}
          </Card>
        ) : null}
      </div>
      {visitors.state === "on" && visitors.euExcluded ? (
        <div className="mt-3">
          <Note icon={Info}>{common("euExcluded")}</Note>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Pfeil oben rechts in einer Kachel; mit Ziel wird die ganze Kachel zum Link. Führen mehrere Kacheln
 * nebeneinander zum selben Ziel, ist nur die erste mit der Tastatur erreichbar (`repeat` für die
 * übrigen) – sonst stünde derselbe Link mehrmals hintereinander in der Tab-Reihenfolge.
 */
function TileArrow({ href, label, repeat = false }: { href: string | null; label: string; repeat?: boolean }) {
  if (!href) return null;
  return (
    <Link
      href={href}
      className={`${styles.tileLink} ${styles.tileArrow}`}
      aria-label={repeat ? undefined : label}
      aria-hidden={repeat ? "true" : undefined}
      tabIndex={repeat ? -1 : undefined}
    >
      <ArrowUpRight aria-hidden="true" strokeWidth={2} />
    </Link>
  );
}

// ---- Projekt als Karte --------------------------------------------------------------------------

async function ProjectTile({
  project,
  websites,
  apps,
  lang,
  single,
}: {
  project: PortalProject;
  websites: PortalWebsites["items"];
  apps: PortalApp[];
  lang: Lang;
  single: boolean;
}) {
  const t = await getTranslations("project");
  const o = await getTranslations("overview.project");
  const common = await getTranslations("common");
  const kind = projectKind(project.type);
  const Icon = KIND_ICON[kind];
  const percent = typeof project.progressPercent === "number" ? Math.min(100, Math.max(0, Math.round(project.progressPercent))) : null;
  const step = stepNumber(project.stage);
  const titleId = `projekat-${project.id}`;
  const waitingForCustomer = project.nextStep?.waitingFor === "customer";
  const liveHost = project.liveUrl && project.domain ? project.domain : null;
  const updated = dateOf(project.updatedAt, lang);

  return (
    <Card as="li" className={`${single ? "" : styles.c6} ${styles.tile}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="site-label flex items-center gap-2">
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {t(`type.${kind}`)}
          </p>
          <h3 id={titleId} className="mt-2 break-words text-site-tile text-site-fg-1">
            <Link href={`/projekti/${project.id}`} className={`site-card-link ${styles.tileLink}`} aria-label={t("detailsFor", { name: projectName(project) })}>
              {projectName(project)}
            </Link>
          </h3>
          {project.domain ? <p className="mt-1 break-all text-site-small text-site-fg-2">{project.domain}</p> : null}
        </div>
        <Pill tone={project.stage === "live" ? "dark" : "none"}>{t(`stage.${project.stage}`)}</Pill>
      </div>

      {project.stage !== "paused" ? (
        <div className="mt-6">
          <Steps stage={project.stage} />
        </div>
      ) : null}

      {percent !== null || step !== null ? (
        <div className="mt-5 border-t border-site-line pt-4">
          {percent !== null ? <progress className="site-progress" max={100} value={percent} aria-labelledby={`${titleId}-napredak`} /> : null}
          <div className={styles.progressRow}>
            {percent !== null ? (
              <p id={`${titleId}-napredak`} className="font-semibold text-site-fg-1">
                {t("progress", { percent })}
              </p>
            ) : (
              <span />
            )}
            {step !== null ? <p className="text-site-fg-2">{t("step", { current: step, total: STAGE_STEPS.length })}</p> : null}
          </div>
        </div>
      ) : null}

      {project.nextStep ? (
        <div className="mt-5 rounded-site-tile bg-site-ink-3 p-4 sm:p-5">
          <p className="site-label">{t("next")}</p>
          <p className="mt-2 text-[1.0625rem] font-semibold leading-snug text-site-fg-1">{project.nextStep.text}</p>
          <p className={`${styles.who} mt-3`} data-side={project.nextStep.waitingFor}>
            <span className={styles.whoDot} aria-hidden="true" />
            <span>{t(`waiting.${project.nextStep.waitingFor}`)}</span>
            {project.nextStep.dueDate ? (
              <>
                <span aria-hidden="true">·</span>
                <span className={waitingForCustomer ? "" : "font-medium"}>{t("due", { date: dayShort(project.nextStep.dueDate, lang) })}</span>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      {websites.length > 0 || apps.length > 0 ? (
        <ul className={`${styles.facts} mt-5`}>
          {websites.map((site) => (
            <li key={site.domain} className="contents">
              <span className={styles.fact}>
                <span className={styles.factDot} data-tone={site.status === "up" ? "ok" : site.status === "down" ? "bad" : "none"} aria-hidden="true" />
                {websites.length > 1 ? `${site.domain}: ` : ""}
                {o(`site.${site.status}`)}
              </span>
              {site.visits7d !== null ? (
                <span className={styles.fact}>
                  {o.rich("site.visits", { n: formatNumber(site.visits7d, lang), b: (chunks) => <b>{chunks}</b> })}
                </span>
              ) : null}
              {site.uptime30dPercent !== null ? (
                <span className={styles.fact}>
                  {o.rich("site.uptime", { n: formatUptime(site.uptime30dPercent, lang), b: (chunks) => <b>{chunks}</b> })}
                </span>
              ) : null}
            </li>
          ))}
          {apps.map((app) => (
            <li key={app.appId} className="contents">
              <span className={styles.fact}>
                {o(`app.${app.platform}`)}
                {app.version ? <b>{app.version}</b> : null}
                <span aria-hidden="true">·</span>
                {o(app.published ? "app.published" : "app.testing")}
              </span>
              {app.rating !== null && app.ratingCount > 0 ? (
                <span className={styles.fact}>
                  <Star aria-hidden="true" className="fill-site-accent text-site-accent" strokeWidth={0} />
                  <b>{formatNumber(app.rating, lang, 1)}</b>
                  <span className="sr-only">{o("app.ratingSr")}</span>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-5 text-site-small text-site-fg-3">
        {updated ? <p>{t("updated", { date: updated })}</p> : <span />}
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
        ) : (
          <span className="inline-flex min-h-11 items-center gap-1 font-semibold text-site-accent-text" aria-hidden="true">
            {o("details")}
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </span>
        )}
      </div>
    </Card>
  );
}

// ---- Rechnungen, Ablauf, Wartung ----------------------------------------------------------------

async function Dates({
  overview,
  features,
  lang,
  now,
}: {
  overview: PortalOverview;
  features: PortalFeatures | null;
  lang: Lang;
  now: number;
}) {
  const t = await getTranslations("overview.dates");
  const common = await getTranslations("readCommon");
  const invoices = overview.invoices;
  const expiry = overview.nextExpiry;
  const maintenance = overview.nextMaintenance;
  const showInvoices = invoices !== null || Boolean(features?.invoices);
  const showDomains = expiry !== null || maintenance !== null || Boolean(features?.domains);
  if (!showInvoices && !showDomains) return null;
  const maintenanceDay = maintenance ? localDay(maintenance.startsAt) : null;
  const today = localDay(now);
  const untilMaintenance = today && maintenanceDay ? daysBetween(today, maintenanceDay) : null;

  return (
    <section aria-labelledby="rokovi" className={styles.section}>
      <SectionHead id="rokovi" title={t("title")} />
      <div className={styles.grid}>
        {showInvoices ? (
          <Card
            className={`${styles.c4} ${styles.tile}`}
            label={t("invoices.label")}
            aside={<TileArrow href={features?.invoices ? "/ponude-i-racuni" : null} label={t("invoices.open")} />}
          >
            {invoices === null ? (
              <Empty icon={ReceiptText} title={t("invoices.none")} />
            ) : invoices.openCount === 0 ? (
              <>
                <p className={styles.num} data-size="sm">
                  {t("invoices.paid")}
                </p>
                <p className={styles.hint}>{t("invoices.paidHint")}</p>
              </>
            ) : (
              <>
                <p className={styles.num}>{formatMoney(invoices.openCents, invoices.currency, lang)}</p>
                <p className={styles.numLabel}>{t("invoices.count", { count: invoices.openCount })}</p>
                {invoices.overdueCount > 0 ? (
                  <p className={styles.hintRow}>
                    <Pill tone="bad">{t("invoices.overdue", { count: invoices.overdueCount })}</Pill>
                  </p>
                ) : (
                  <p className={styles.hint}>{t("invoices.onTime")}</p>
                )}
              </>
            )}
          </Card>
        ) : null}

        {showDomains ? (
          <>
            <Card
              className={`${styles.c4} ${styles.tile}`}
              label={t("expiry.label")}
              aside={<TileArrow href={features?.domains ? "/domeni" : null} label={t("expiry.open")} />}
            >
              {expiry ? (
                <>
                  <p className={styles.num}>
                    {expiry.days >= 0 ? formatNumber(expiry.days, lang) : t("expiry.expired")}
                    {expiry.days >= 0 ? <span className={styles.unit}>{t("expiry.unit", { days: expiry.days })}</span> : null}
                  </p>
                  <p className={`${styles.numLabel} flex items-start gap-2`}>
                    {expiry.kind === "ssl" ? <Lock aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={1.75} /> : <Globe aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={1.75} />}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{t(`expiry.${expiry.kind}`, { name: expiry.name })}</span>
                  </p>
                  <p className={styles.hintRow}>
                    <span>{t("expiry.on", { date: dayFull(expiry.date, lang) })}</span>
                    {expiryTone(expiry.days) !== "ok" ? <Pill tone={expiryTone(expiry.days)}>{t("expiry.soon")}</Pill> : null}
                  </p>
                </>
              ) : (
                <Empty icon={Globe} title={t("expiry.none")} />
              )}
            </Card>

            <Card
              className={`${styles.c4} ${styles.tile}`}
              label={t("maintenance.label")}
              aside={<TileArrow href={features?.domains ? "/domeni" : null} label={t("maintenance.open")} repeat />}
            >
              {maintenance && maintenanceDay ? (
                <>
                  <p className={styles.num} data-size="sm">
                    {dayWithWeekday(maintenanceDay, lang)}
                    <span className={styles.unit}>{t("maintenance.at", { time: timeOf(maintenance.startsAt) })}</span>
                  </p>
                  <p className={styles.numLabel}>{maintenance.title ?? t("maintenance.untitled")}</p>
                  <p className={styles.hintRow}>
                    <CalendarClock aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>
                      {maintenance.project}
                      {untilMaintenance !== null && untilMaintenance >= 0 ? ` · ${daysText(common, untilMaintenance)}` : ""}
                    </span>
                  </p>
                </>
              ) : (
                <Empty icon={Wrench} title={t("maintenance.none")} />
              )}
            </Card>
          </>
        ) : null}
      </div>
    </section>
  );
}
