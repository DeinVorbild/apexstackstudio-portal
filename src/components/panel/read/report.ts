/**
 * Monatsbericht (`GET /reports/:month`). Der Aufbau ist in der Schnittstelle noch nicht verbindlich
 * beschrieben – das Panel liest deshalb nur, was es kennt, und jedes Feld einzeln: Fehlt etwas oder
 * hat es eine andere Form, entfällt genau dieser Teil. Unbekannte Felder werden ignoriert, technische
 * Fehlertexte (`error`) nie gelesen. Was am Ende nichts enthält, erscheint nicht.
 *
 * Bekannte Felder (so baut das Control Center den Bericht heute): month, periodStart, periodEnd,
 * projects, overallUptimePercent, monitors, incidents, maintenance, domains, traffic, apps, speed.
 */

export interface ReportMonitor {
  name: string;
  url: string | null;
  uptimePercent: number | null;
  avgLatencyMs: number | null;
  incidents: number | null;
  downtimeMinutes: number | null;
}
export interface ReportIncident {
  monitor: string;
  startedAt: string;
  endedAt: string | null;
  minutes: number | null;
}
export interface ReportMaintenance {
  project: string;
  title: string | null;
  status: string | null;
  startsAt: string;
  endsAt: string | null;
}
export interface ReportDomain {
  name: string;
  expiresAt: string | null;
  sslValidTo: string | null;
}
export interface ReportTraffic {
  domain: string;
  requests: number | null;
  uniques: number | null;
  pageViews: number | null;
  securityEvents: number | null;
  mitigated: number | null;
  cachedPercent: number | null;
}
export interface ReportApp {
  name: string;
  platform: string | null;
  version: string | null;
  reviews: number | null;
  avgRating: number | null;
}
export interface ReportSpeed {
  name: string;
  url: string | null;
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  lcpMs: number | null;
  measuredAt: string | null;
}
export interface ReportView {
  month: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  projects: Array<{ name: string; type: string | null; domain: string | null }>;
  overallUptimePercent: number | null;
  monitors: ReportMonitor[];
  incidents: ReportIncident[];
  maintenance: ReportMaintenance[];
  domains: ReportDomain[];
  traffic: ReportTraffic[];
  apps: ReportApp[];
  speed: ReportSpeed[];
  /** Summe der Ausfallminuten (aus den Monitoren, sonst aus den Ausfällen); null = unbekannt */
  downtimeMinutes: number | null;
  /** gibt es über die Projektliste hinaus etwas zu zeigen? */
  hasDetails: boolean;
}

type Rec = Record<string, unknown>;

function rec(value: unknown): Rec | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Rec) : null;
}
function list(value: unknown): Rec[] {
  return Array.isArray(value) ? value.map(rec).filter((r): r is Rec => r !== null) : [];
}
function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}
/** Zahl oder null – nie 0 als Ersatz für „fehlt“. */
function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function stamp(value: unknown): string | null {
  const s = text(value);
  return s && !Number.isNaN(Date.parse(s)) ? s : null;
}
function keep<T>(items: Array<T | null>): T[] {
  return items.filter((item): item is T => item !== null);
}

export function readReport(raw: unknown): ReportView {
  const r = rec(raw) ?? {};

  const projects = keep(
    list(r.projects).map((p) => {
      const name = text(p.name);
      return name ? { name, type: text(p.type), domain: text(p.domain) } : null;
    }),
  );
  const monitors = keep(
    list(r.monitors).map((m): ReportMonitor | null => {
      const name = text(m.name);
      if (!name) return null;
      return {
        name,
        url: text(m.url),
        uptimePercent: num(m.uptimePercent),
        avgLatencyMs: num(m.avgLatencyMs),
        incidents: num(m.incidents),
        downtimeMinutes: num(m.downtimeMinutes),
      };
    }),
  );
  const incidents = keep(
    list(r.incidents).map((i): ReportIncident | null => {
      const monitor = text(i.monitor);
      const startedAt = stamp(i.startedAt);
      if (!monitor || !startedAt) return null;
      return { monitor, startedAt, endedAt: stamp(i.endedAt), minutes: num(i.minutes) };
    }),
  );
  const maintenance = keep(
    list(r.maintenance).map((w): ReportMaintenance | null => {
      const project = text(w.project);
      const startsAt = stamp(w.startsAt);
      if (!project || !startsAt) return null;
      return { project, title: text(w.title), status: text(w.status), startsAt, endsAt: stamp(w.endsAt) };
    }),
  );
  const domains = keep(
    list(r.domains).map((d): ReportDomain | null => {
      const name = text(d.name);
      return name ? { name, expiresAt: stamp(d.expiresAt), sslValidTo: stamp(d.sslValidTo) } : null;
    }),
  );
  const traffic = keep(
    list(r.traffic).map((t): ReportTraffic | null => {
      const domain = text(t.domain);
      if (!domain) return null;
      return {
        domain,
        requests: num(t.requests),
        uniques: num(t.uniques),
        pageViews: num(t.pageViews),
        securityEvents: num(t.securityEvents),
        mitigated: num(t.mitigated),
        cachedPercent: num(t.cachedPercent),
      };
    }),
  );
  const apps = keep(
    list(r.apps).map((a): ReportApp | null => {
      const name = text(a.name);
      if (!name) return null;
      return { name, platform: text(a.platform), version: text(a.version), reviews: num(a.reviews), avgRating: num(a.avgRating) };
    }),
  );
  const speed = keep(
    list(r.speed).map((s): ReportSpeed | null => {
      const name = text(s.name);
      if (!name) return null;
      return {
        name,
        url: text(s.url),
        performance: num(s.performance),
        accessibility: num(s.accessibility),
        bestPractices: num(s.bestPractices),
        seo: num(s.seo),
        lcpMs: num(s.lcpMs),
        measuredAt: stamp(s.measuredAt),
      };
    }),
  );

  const known = monitors.map((m) => m.downtimeMinutes).filter((m): m is number => m !== null);
  const fromIncidents = incidents.map((i) => i.minutes).filter((m): m is number => m !== null);
  // Ohne Angabe bleibt es „unbekannt“. Eine vorhandene, leere Liste der Ausfälle heißt dagegen wirklich: keiner.
  const downtimeMinutes = known.length
    ? known.reduce((a, b) => a + b, 0)
    : Array.isArray(r.incidents)
      ? fromIncidents.reduce((a, b) => a + b, 0)
      : null;

  const overallUptimePercent = num(r.overallUptimePercent);
  const month = text(r.month);

  return {
    month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null,
    periodStart: stamp(r.periodStart),
    periodEnd: stamp(r.periodEnd),
    projects,
    overallUptimePercent,
    monitors,
    incidents,
    maintenance,
    domains,
    traffic,
    apps,
    speed,
    downtimeMinutes,
    hasDetails:
      overallUptimePercent !== null ||
      monitors.length + incidents.length + maintenance.length + domains.length + traffic.length + apps.length + speed.length > 0,
  };
}
