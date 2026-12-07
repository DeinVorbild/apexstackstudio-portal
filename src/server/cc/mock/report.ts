import type { PortalReport } from "../types";
import type { MockCustomer } from "./sample";
import { DAY_MS, iso, noise } from "./time";

/**
 * Beispiel für einen Monatsbericht (`GET /reports/:month`) – in der Form, in der das Control Center
 * den Bericht heute baut: Zeitraum, Projekte, Erreichbarkeit je Website mit Ausfällen, Wartungen,
 * Domains, Zahlen von Cloudflare (Anfragen, Seitenaufrufe, abgewehrte Angriffe), Apps und die letzte
 * PageSpeed-Messung. Alles erfunden, aber in sich stimmig, und für denselben Monat immer gleich.
 *
 * Der Aufbau ist in der Schnittstelle noch nicht verbindlich beschrieben – die Oberfläche liest
 * deshalb jedes Feld einzeln (src/components/panel/read/report.ts) und kommt auch mit weniger aus.
 */
export function sampleReport(def: MockCustomer, month: string, nowMs: number): PortalReport {
  const [year = 1970, monthNo = 1] = month.split("-").map(Number);
  // Monatsgrenzen in der Zeit von Montenegro (Sommerzeit grob: April bis Oktober)
  const offsetMs = (monthNo >= 4 && monthNo <= 10 ? 2 : 1) * 3_600_000;
  const nextOffsetMs = (monthNo + 1 >= 4 && monthNo + 1 <= 10 ? 2 : 1) * 3_600_000;
  const start = Date.UTC(year, monthNo - 1, 1) - offsetMs;
  const fullEnd = Date.UTC(year, monthNo, 1) - nextOffsetMs;
  const end = Math.min(fullEnd, nowMs);
  const days = Math.max(1, Math.round((end - start) / DAY_MS));
  const monthSeed = year * 12 + monthNo;
  const minutesInMonth = days * 1440;
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const monitors = def.sites.map((site, i) => {
    // nicht jeder Monat hat einen Ausfall: etwa jeder dritte, 4 bis 21 Minuten
    const chance = noise(monthSeed + i * 17, 3);
    const downtimeMinutes = chance > 0.66 ? 4 + Math.floor(noise(monthSeed + i * 17, 5) * 18) : 0;
    return {
      name: site.domain,
      url: site.url,
      checks: minutesInMonth,
      uptimePercent: round2(((minutesInMonth - downtimeMinutes) / minutesInMonth) * 100),
      avgLatencyMs: Math.round(site.latencyMs * (0.92 + 0.16 * noise(monthSeed + i, 7))),
      incidents: downtimeMinutes > 0 ? 1 : 0,
      downtimeMinutes,
    };
  });
  const downtimeTotal = monitors.reduce((sum, m) => sum + m.downtimeMinutes, 0);

  const incidents = monitors
    .filter((m) => m.downtimeMinutes > 0)
    .map((m, i) => {
      const startedAt = start + Math.floor(noise(monthSeed + i, 11) * Math.max(1, days - 1)) * DAY_MS + 3 * 3_600_000 + 14 * 60_000;
      return {
        monitor: m.name,
        startedAt: iso(startedAt),
        endedAt: iso(startedAt + m.downtimeMinutes * 60_000),
        minutes: m.downtimeMinutes,
        // technische Fehlertexte bleiben im Control Center
        error: null,
      };
    });

  const firstSite = def.sites[0];
  const firstProject = firstSite ? def.projects.find((p) => p.id === firstSite.projectId) : undefined;
  const maintenanceStart = start + Math.min(days - 1, 14) * DAY_MS + 4 * 3_600_000;
  const maintenance =
    firstProject && maintenanceStart < end
      ? [
          {
            project: firstProject.name,
            title: def.maintenance[0]?.title ?? null,
            status: "completed",
            startsAt: iso(maintenanceStart),
            endsAt: iso(maintenanceStart + 40 * 60_000),
          },
        ]
      : [];

  const todayNo = Math.floor(nowMs / DAY_MS);
  return {
    month,
    periodStart: iso(start),
    periodEnd: iso(end),
    customer: { ...def.customer },
    projects: def.projects.map((p) => ({ id: p.id, name: p.name, type: p.type, domain: p.domain })),
    monitors,
    overallUptimePercent: monitors.length ? round2(((minutesInMonth * monitors.length - downtimeTotal) / (minutesInMonth * monitors.length)) * 100) : null,
    incidents,
    maintenance,
    domains: def.sites.map((site) => ({
      name: site.domain,
      expiresAt: site.domainExpiresInDays === null ? null : iso((todayNo + site.domainExpiresInDays) * DAY_MS),
      sslValidTo: site.sslValidInDays === null ? null : iso((todayNo + site.sslValidInDays) * DAY_MS + 23 * 3_600_000 + 59 * 60_000),
    })),
    traffic: def.sites
      .filter((site) => site.analytics !== null && def.features.visitors)
      .map((site, i) => {
        const perDay = site.analytics?.visitsPerDay ?? 0;
        const pagesPerVisit = site.analytics?.pagesPerVisit ?? 1;
        const uniques = Math.round(perDay * days * (0.88 + 0.2 * noise(monthSeed + i, 13)));
        const pageViews = Math.round(uniques * pagesPerVisit);
        const requests = Math.round(pageViews * 14.5);
        const securityEvents = Math.round(requests * 0.004);
        return {
          domain: site.domain,
          requests,
          uniques,
          pageViews,
          securityEvents,
          mitigated: Math.round(securityEvents * 0.9),
          cachedPercent: 71 + Math.floor(noise(monthSeed + i, 19) * 12),
        };
      }),
    apps: def.apps.map((app, i) => ({
      name: app.name,
      platform: app.platform,
      version: app.version,
      reviews: app.rating === null ? 0 : 1 + Math.floor(noise(monthSeed + i, 23) * 4),
      avgRating: app.rating,
    })),
    speed: def.sites
      .filter((site) => site.speed !== null)
      .map((site) => ({
        name: site.domain,
        url: site.url,
        performance: site.speed?.performance ?? null,
        accessibility: 96,
        bestPractices: 100,
        seo: site.speed?.seo ?? null,
        lcpMs: 2100,
        measuredAt: iso(end - 2 * DAY_MS),
      })),
  };
}
