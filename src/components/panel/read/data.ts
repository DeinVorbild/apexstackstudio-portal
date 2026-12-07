import "server-only";
import type { BoundPanelData } from "@/server/cc/panel-data";
import type {
  BinaryFile,
  Lang,
  PortalActivity,
  PortalApp,
  PortalApps,
  PortalAppUsage,
  PortalDomains,
  PortalFeatures,
  PortalMaintenance,
  PortalOverview,
  PortalProject,
  PortalProjects,
  PortalReport,
  PortalUptime,
  PortalVisitorDetail,
  PortalVisitors,
  PortalVisitorsToday,
  PortalWebsites,
} from "@/server/cc/types";
import { load, type Loaded } from "@/server/load";
import { metricsOf } from "./logic";
import { monitorKind, monitorOf, projectArea, projectName, systemInfo, type SystemInfo } from "./sort";
import {
  PROJECT_RANGES,
  UPTIME_RANGES,
  VISITOR_RANGES,
  parseLang,
  parseMonth,
  parseProjectId,
  parseRange,
  parseSiteId,
  type ProjectRange,
  type Raw,
  type UptimeRange,
  type VisitorRange,
} from "./params";

/**
 * Daten für die lesenden Seiten. Jede Funktion bekommt die Datenschicht, die fest an das angemeldete
 * Konto gebunden ist (`panelFor` über `panelContext`) – es gibt hier keinen Weg, einen anderen Kunden
 * anzugeben. Angaben aus der Adresse (Website, Monat, Projekt, Zeitraum) werden zuerst streng geprüft
 * und dann NUR in den Listen gesucht, die das Control Center für diesen Schlüssel liefert: Eine fremde
 * Kennung findet sich dort nicht und führt zu „gibt es nicht“.
 *
 * Eine Störung (429, 5xx, Zeitlimit) zerbricht keine Seite: Der betroffene Teil kommt als
 * `{ ok: false }` zurück und die Seite zeigt dort eine neutrale Meldung.
 */

export type Part<T> = Loaded<T>;
/** Teil, den es für diesen Kunden nicht gibt (features) – wird gar nicht erst abgefragt. */
export type OptionalPart<T> = Loaded<T> | null;

const ask = <T>(wanted: boolean | undefined, what: () => Promise<T>): Promise<OptionalPart<T>> =>
  wanted ? load(what) : Promise.resolve(null);

// ---- Pregled ----------------------------------------------------------------------------------

export interface OverviewData {
  overview: Part<PortalOverview>;
  projects: Part<PortalProjects>;
  websites: OptionalPart<PortalWebsites>;
  apps: OptionalPart<PortalApps>;
  /** 30 Tage, für die kleine Linie */
  visitors: OptionalPart<PortalVisitors>;
  /** 30 Tage – nur wenn es Technik im Hintergrund gibt (Status je Server) */
  uptime: OptionalPart<PortalUptime>;
}

export async function loadOverview(
  panel: BoundPanelData,
  features: PortalFeatures | null,
  opts: { hasSystem?: boolean } = {},
): Promise<OverviewData> {
  const [overview, projects, websites, apps, visitors, uptime] = await Promise.all([
    load(() => panel.getOverview()),
    load(() => panel.getProjects()),
    ask(features?.websites, () => panel.getWebsites()),
    ask(features?.apps, () => panel.getApps()),
    ask(features?.visitors, () => panel.getVisitors(30)),
    ask(features?.uptime && opts.hasSystem, () => panel.getUptime(30)),
  ]);
  return { overview, projects, websites, apps, visitors, uptime };
}

// ---- Aplikacije -------------------------------------------------------------------------------

export type AppsData =
  | { state: "unavailable" }
  | {
      state: "ok";
      projects: PortalProject[];
      apps: Part<PortalApps>;
      /** 30 Tage Verlauf (⏳ – fehlt, solange das Control Center ihn nicht liefert) */
      usage: OptionalPart<PortalAppUsage>;
    };

export async function loadApps(panel: BoundPanelData, features: PortalFeatures | null): Promise<AppsData> {
  const [projects, apps, usage] = await Promise.all([
    load(() => panel.getProjects()),
    load(() => panel.getApps()),
    ask(features?.apps, () => panel.getAppUsage(30)),
  ]);
  if (!projects.ok) return { state: "unavailable" };
  return { state: "ok", projects: projects.data.items, apps, usage };
}

// ---- Projekat ---------------------------------------------------------------------------------

export type ProjectData =
  | { state: "not_found" }
  | { state: "unavailable" }
  | {
      state: "ok";
      days: ProjectRange;
      project: PortalProject;
      /** Websites, Apps, Besucher, Nutzung und Geschäftszahlen NUR dieses Projekts */
      websites: OptionalPart<PortalWebsites["items"]>;
      apps: OptionalPart<PortalApp[]>;
      visitors: OptionalPart<PortalVisitors["sites"]>;
      usage: OptionalPart<PortalAppUsage["apps"]>;
      activity: OptionalPart<PortalActivity["projects"][number]["metrics"]>;
      /** Technik im Hintergrund: Stand des zugehörigen Monitors (status unknown = keiner zugeordnet) */
      system: OptionalPart<SystemInfo>;
      /** hat der Kunde Apps bzw. einen Sajt? (für die Symbole in der Server-Szene) */
      hasApps: boolean;
      hasSites: boolean;
    };

function only<T, U>(part: OptionalPart<T>, pick: (data: T) => U): OptionalPart<U> {
  if (!part) return null;
  return part.ok ? { ok: true, data: pick(part.data) } : part;
}

export async function loadProject(
  panel: BoundPanelData,
  features: PortalFeatures | null,
  rawId: Raw,
  rawDays: Raw,
): Promise<ProjectData> {
  const id = parseProjectId(rawId);
  const days = parseRange(rawDays, PROJECT_RANGES, 30);
  if (!id || days === null) return { state: "not_found" };

  const projects = await load(() => panel.getProjects());
  if (!projects.ok) return { state: "unavailable" };
  // gesucht wird nur unter den Projekten DIESES Kunden
  const project = projects.data.items.find((p) => p.id === id);
  if (!project) return { state: "not_found" };

  const isApp = project.type === "ios_app" || project.type === "android_app";
  const isSystem = projectArea(project.type) === "system";
  const [websites, apps, visitors, usage, activity, uptime] = await Promise.all([
    ask(features?.websites, () => panel.getWebsites()),
    ask(features?.apps, () => panel.getApps()),
    ask(features?.visitors, () => panel.getVisitors(days)),
    ask(features?.apps && isApp, () => panel.getAppUsage(days)),
    ask(features?.activity, () => panel.getActivity(days)),
    ask(features?.uptime && isSystem, () => panel.getUptime(30)),
  ]);

  const mine = only(apps, (data) => data.items.filter((app) => app.projectId === project.id));
  const appIds = new Set(mine?.ok ? mine.data.map((app) => app.appId) : []);
  return {
    state: "ok",
    days,
    project,
    websites: only(websites, (data) => data.items.filter((site) => site.projectId === project.id)),
    apps: mine,
    visitors: only(visitors, (data) => data.sites.filter((site) => site.projectId === project.id)),
    usage: only(usage, (data) => data.apps.filter((app) => appIds.has(app.appId))),
    activity: only(activity, (data) => metricsOf(data, project.id)),
    system: only(uptime, (data) => systemInfo(project, data)),
    hasApps: projects.data.items.some((p) => projectArea(p.type) === "apps"),
    hasSites: projects.data.items.some((p) => projectArea(p.type) === "sites"),
  };
}

// ---- Posjete ----------------------------------------------------------------------------------

export type VisitorsData =
  | { state: "not_found" }
  | { state: "unavailable" }
  /** keine Besucherzählung eingerichtet – nie „0 Besuche“ */
  | { state: "off"; days: VisitorRange }
  | {
      state: "ok";
      days: VisitorRange;
      sites: Array<{ siteId: string; host: string }>;
      site: PortalVisitors["sites"][number];
      /** heute bis jetzt gegen gestern – nur der Eintrag der gewählten Website; null = keine Angabe */
      today: Part<{ date: string | null; until: string | null; source: "live" | "stored"; entry: PortalVisitorsToday["sites"][number] | null }>;
      detail: Part<PortalVisitorDetail>;
    };

export async function loadVisitors(panel: BoundPanelData, rawDays: Raw, rawSite: Raw): Promise<VisitorsData> {
  const days = parseRange(rawDays, VISITOR_RANGES, 30);
  const wanted = parseSiteId(rawSite);
  if (days === null || wanted === null) return { state: "not_found" };

  const visitors = await load(() => panel.getVisitors(days));
  if (!visitors.ok) return { state: "unavailable" };
  const sites = visitors.data.sites;
  // Die gewünschte Website muss in der Liste DIESES Kunden stehen – sonst gibt es sie nicht.
  const site = wanted === undefined ? sites[0] : sites.find((s) => s.siteId === wanted);
  if (!site) return wanted === undefined ? { state: "off", days } : { state: "not_found" };

  const [today, detail] = await Promise.all([
    load(() => panel.getVisitorsToday()),
    load(() => panel.getVisitorDetail(site.siteId)),
  ]);
  return {
    state: "ok",
    days,
    sites: sites.map((s) => ({ siteId: s.siteId, host: s.host })),
    site,
    today: today.ok
      ? {
          ok: true,
          data: {
            date: today.data.date,
            until: today.data.until,
            source: today.data.source,
            entry: today.data.sites.find((s) => s.siteId === site.siteId) ?? null,
          },
        }
      : today,
    detail,
  };
}

// ---- Dostupnost -------------------------------------------------------------------------------

export type UptimeData =
  | { state: "not_found" }
  | { state: "unavailable" }
  | {
      state: "ok";
      days: UptimeRange;
      uptime: PortalUptime;
      /** Website oder Technik im Hintergrund je Monitor-ID */
      kinds: Record<string, "website" | "system">;
      /** Projektname statt Adresse bei der Technik im Hintergrund (je Monitor-Name) */
      labels: Record<string, string>;
    };

export async function loadUptime(panel: BoundPanelData, rawDays: Raw, features: PortalFeatures | null = null): Promise<UptimeData> {
  const days = parseRange(rawDays, UPTIME_RANGES, 30);
  if (days === null) return { state: "not_found" };
  const [uptime, projects, websites] = await Promise.all([
    load(() => panel.getUptime(days)),
    load(() => panel.getProjects()),
    ask(features?.websites, () => panel.getWebsites()),
  ]);
  if (!uptime.ok) return { state: "unavailable" };
  const items = projects.ok ? projects.data.items : [];
  const sites = websites?.ok ? websites.data.items : [];
  const kinds: Record<string, "website" | "system"> = {};
  const labels: Record<string, string> = {};
  for (const monitor of uptime.data.monitors) {
    // ohne Projektliste lieber alles wie bisher als Website zeigen
    const kind = projects.ok ? monitorKind(monitor, items, sites) : "website";
    kinds[monitor.id] = kind;
    if (kind === "system") {
      const project =
        (monitor.projectId ? items.find((p) => p.id === monitor.projectId) : undefined) ??
        items.find((p) => projectArea(p.type) !== "sites" && monitorOf(p, [monitor]) === monitor);
      if (project) labels[monitor.name] = projectName(project);
    }
  }
  return { state: "ok", days, uptime: uptime.data, kinds, labels };
}

// ---- Domeni i održavanje ----------------------------------------------------------------------

export interface DomainsData {
  domains: Part<PortalDomains>;
  maintenance: Part<PortalMaintenance>;
}

export async function loadDomains(panel: BoundPanelData): Promise<DomainsData> {
  const [domains, maintenance] = await Promise.all([load(() => panel.getDomains()), load(() => panel.getMaintenance())]);
  return { domains, maintenance };
}

// ---- Izvještaji -------------------------------------------------------------------------------

export type ReportsData =
  | { state: "not_found" }
  | { state: "unavailable" }
  /** noch kein Monat vorhanden */
  | { state: "empty" }
  | { state: "ok"; months: string[]; month: string; report: Part<PortalReport> };

export async function loadReports(panel: BoundPanelData, rawMonth: Raw): Promise<ReportsData> {
  const wanted = parseMonth(rawMonth);
  if (wanted === null) return { state: "not_found" };
  const reports = await load(() => panel.getReports());
  if (!reports.ok) return { state: "unavailable" };
  const months = reports.data.months.filter((m) => parseMonth(m));
  // Der gewünschte Monat muss in der Liste DIESES Kunden stehen.
  const month = wanted === undefined ? months[0] : months.find((m) => m === wanted);
  if (!month) return wanted === undefined ? { state: "empty" } : { state: "not_found" };
  const report = await load(() => panel.getReport(month));
  if (!report.ok && report.code === "not_found") return { state: "not_found" };
  return { state: "ok", months, month, report };
}

/**
 * Monatsbericht als PDF für den Route-Handler. Monat streng `JJJJ-MM`, Sprache nur me|en|de (ohne
 * Angabe: die Sprache des Kontos). Das PDF holt die Datenschicht mit dem Schlüssel des angemeldeten
 * Kontos – ein Monat eines anderen Kunden ist dort „nicht gefunden“. Fehler der Datenschicht (CcError)
 * reicht die Funktion weiter; der Rahmen der API übersetzt sie in eine neutrale Antwort.
 */
export async function loadReportPdf(
  panel: BoundPanelData,
  rawMonth: Raw,
  rawLang: Raw | null,
  accountLang: Lang,
): Promise<{ ok: true; file: BinaryFile; month: string; lang: Lang } | { ok: false; field: "month" | "lang" }> {
  const month = parseMonth(rawMonth);
  const lang = parseLang(rawLang);
  if (!month) return { ok: false, field: "month" };
  if (lang === null) return { ok: false, field: "lang" };
  const chosen = lang ?? accountLang;
  const file = await panel.getReportPdf(month, chosen);
  return { ok: true, file, month, lang: chosen };
}
