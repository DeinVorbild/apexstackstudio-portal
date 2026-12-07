import { beforeAll, describe, expect, it } from "vitest";
import {
  loadDomains,
  loadOverview,
  loadProject,
  loadReportPdf,
  loadReports,
  loadUptime,
  loadVisitors,
} from "@/components/panel/read/data";
import { visitorsSummary, waitingItems } from "@/components/panel/read/logic";
import { readReport } from "@/components/panel/read/report";
import { reportPdfResponse } from "@/components/panel/read/report-pdf";
import { CcError, panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import type { PortalFeatures } from "@/server/cc/types";
import { registerUser } from "../helpers/users";

/**
 * Daten der lesenden Seiten – genau die Funktionen, die die Seiten aufrufen (Pregled, Projekat,
 * Posjete, Dostupnost, Domeni, Izvještaji, PDF).
 *
 * Kern: Rechtetrennung. Kunde A sieht in keinem dieser Bereiche Daten von Kunde B oder C, auch nicht
 * über fremde Kennungen in der Adresse (Projekt, Website, Monat). Dazu die Fälle der Schnittstelle:
 * Störung, leere Listen, keine Besucherzählung, „ohne EU“, laufender Ausfall.
 */

let a: BoundPanelData;
let b: BoundPanelData;
let c: BoundPanelData;
let fa: PortalFeatures;
let fb: PortalFeatures;
let fc: PortalFeatures;
let userA: { id: string };

const A_PROJECT_WEB = "a0000000-0000-4000-8000-000000000001";
const A_PROJECT_APP = "a0000000-0000-4000-8000-000000000002";
const B_PROJECT = "a0000000-0000-4000-8000-000000000021";
const C_PROJECT_HOTEL = "a0000000-0000-4000-8000-000000000031";
const C_PROJECT_APP = "a0000000-0000-4000-8000-000000000033";
const A_SITE = "50000000000040008000000000000001";
const B_SITE = "50000000000040008000000000000021";
const C_SITE_HOTEL = "50000000000040008000000000000031";
const C_SITE_SHOP = "50000000000040008000000000000032";

const MARKS = {
  a: ["Test d.o.o.", "K-9001", "test-doo.example", "Web-sajt", "Mobilna aplikacija", "Test aplikacija", A_PROJECT_WEB, A_SITE],
  b: ["Drugi Primjer", "K-9002", "zweiter-test.example", B_PROJECT, B_SITE],
  c: ["Treći Primjer", "K-9003", "treci-primjer.example", "Hotel site", "Online shop", "Guest app", "Table bookings", C_PROJECT_HOTEL, C_SITE_HOTEL],
};

/** Alles, was die lesenden Seiten für einen Benutzer laden – über alle Zeiträume, Websites und Monate. */
async function everyPage(panel: BoundPanelData, features: PortalFeatures) {
  const overview = await loadOverview(panel, features);
  const projectIds = overview.projects.ok ? overview.projects.data.items.map((p) => p.id) : [];
  const projects = [];
  for (const id of projectIds) for (const days of ["7", undefined, "90"]) projects.push(await loadProject(panel, features, id, days));
  const visitors = [];
  for (const days of [undefined, "7", "90", "180"]) visitors.push(await loadVisitors(panel, days, undefined));
  const first = visitors[0];
  if (first?.state === "ok") for (const site of first.sites) visitors.push(await loadVisitors(panel, undefined, site.siteId));
  const uptime = [];
  for (const days of [undefined, "7", "90"]) uptime.push(await loadUptime(panel, days));
  const domains = await loadDomains(panel);
  const reports = [await loadReports(panel, undefined)];
  const list = reports[0];
  if (list?.state === "ok") for (const month of list.months) reports.push(await loadReports(panel, month));
  return { overview, projects, visitors, uptime, domains, reports };
}

function fresh() {
  panelData().clear();
}

beforeAll(async () => {
  userA = (await registerUser("test", { name: "Ana Test" })).user;
  a = panelFor(userA);
  b = panelFor((await registerUser("zweiter", { name: "Marko Zweiter" })).user);
  c = panelFor((await registerUser("dritter", { name: "Jelena Treća" })).user);
  fa = (await a.getMe()).features;
  fb = (await b.getMe()).features;
  fc = (await c.getMe()).features;
});

describe("Rechtetrennung in den lesenden Bereichen", () => {
  it("auf keiner Seite von A steht etwas von B oder C – und umgekehrt", async () => {
    const pages = {
      a: JSON.stringify(await everyPage(a, fa)),
      b: JSON.stringify(await everyPage(b, fb)),
      c: JSON.stringify(await everyPage(c, fc)),
    };
    for (const viewer of ["a", "b", "c"] as const) {
      for (const other of (["a", "b", "c"] as const).filter((k) => k !== viewer)) {
        for (const mark of MARKS[other]) expect(pages[viewer], `${viewer} sieht „${mark}“ von ${other}`).not.toContain(mark);
      }
      // Gegenprobe: die eigenen Daten sind da (B hat keine Berichte – Name und Nummer des Kunden stehen dort nur im Rahmen)
      for (const mark of MARKS[viewer].filter((m) => viewer !== "b" || (m !== "Drugi Primjer" && m !== "K-9002"))) {
        expect(pages[viewer], `${viewer} sieht eigenes „${mark}“ nicht`).toContain(mark);
      }
    }
    // in keiner Antwort steht ein Schlüssel
    for (const text of Object.values(pages)) expect(text).not.toMatch(/cpk_|cps_/);
  });

  it("fremdes Projekt in der Adresse: gibt es nicht", async () => {
    expect((await loadProject(b, fb, A_PROJECT_WEB, undefined)).state).toBe("not_found");
    expect((await loadProject(b, fb, A_PROJECT_APP, undefined)).state).toBe("not_found");
    expect((await loadProject(c, fc, A_PROJECT_WEB, undefined)).state).toBe("not_found");
    expect((await loadProject(a, fa, B_PROJECT, undefined)).state).toBe("not_found");
    expect((await loadProject(a, fa, C_PROJECT_HOTEL, "90")).state).toBe("not_found");
    // eigene gehen
    expect((await loadProject(a, fa, A_PROJECT_WEB, undefined)).state).toBe("ok");
    expect((await loadProject(b, fb, B_PROJECT, undefined)).state).toBe("ok");
  });

  it("fremde Website in der Adresse: gibt es nicht – in jedem Zeitraum", async () => {
    for (const days of [undefined, "7", "180"]) {
      expect((await loadVisitors(a, days, B_SITE)).state).toBe("not_found");
      expect((await loadVisitors(a, days, C_SITE_SHOP)).state).toBe("not_found");
      expect((await loadVisitors(b, days, A_SITE)).state).toBe("not_found");
      expect((await loadVisitors(c, days, A_SITE)).state).toBe("not_found");
    }
    const own = await loadVisitors(c, undefined, C_SITE_SHOP);
    expect(own.state === "ok" && own.site.host).toBe("shop.treci-primjer.example");
  });

  it("fremder Monat: Bericht und PDF gibt es nicht", async () => {
    const reportsA = await loadReports(a, undefined);
    const reportsC = await loadReports(c, undefined);
    expect(reportsA.state).toBe("ok");
    expect(reportsC.state).toBe("ok");
    if (reportsA.state !== "ok" || reportsC.state !== "ok") return;
    expect(reportsA.months).toHaveLength(1);
    expect(reportsC.months).toHaveLength(14);
    const onlyC = reportsC.months.find((m) => !reportsA.months.includes(m)) ?? "";
    expect(onlyC).toMatch(/^\d{4}-\d{2}$/);
    // A fragt nach einem Monat, den nur C hat
    expect((await loadReports(a, onlyC)).state).toBe("not_found");
    await expect(loadReportPdf(a, onlyC, "me", "me")).rejects.toMatchObject({ code: "not_found" });
    // B hat gar keine Berichte: jeder Monat ist „gibt es nicht“, auch einer, den A hat
    expect((await loadReports(b, undefined)).state).toBe("empty");
    expect((await loadReports(b, reportsA.months[0])).state).toBe("not_found");
    await expect(loadReportPdf(b, reportsA.months[0], "de", "de")).rejects.toMatchObject({ code: "not_found" });
    // derselbe Monat bei A und C: jeder bekommt seinen eigenen Bericht
    const shared = reportsA.months[0];
    const viaA = await loadReports(a, shared);
    const viaC = await loadReports(c, shared);
    expect(viaA.state === "ok" && viaA.report.ok && viaA.report.data.customer.number).toBe("K-9001");
    expect(viaC.state === "ok" && viaC.report.ok && viaC.report.data.customer.number).toBe("K-9003");
  });

  it("ein Projekt zeigt nur seine eigenen Websites, Apps, Besucher und Geschäftszahlen", async () => {
    const web = await loadProject(a, fa, A_PROJECT_WEB, undefined);
    const app = await loadProject(a, fa, A_PROJECT_APP, undefined);
    expect(web.state).toBe("ok");
    expect(app.state).toBe("ok");
    if (web.state !== "ok" || app.state !== "ok") return;
    expect(web.websites?.ok && web.websites.data.map((s) => s.domain)).toEqual(["test-doo.example"]);
    expect(web.apps?.ok && web.apps.data).toEqual([]);
    expect(web.activity?.ok && web.activity.data).toEqual([]);
    // für eine Website wird die App-Nutzung gar nicht erst abgefragt
    expect(web.usage).toBeNull();
    expect(app.websites?.ok && app.websites.data).toEqual([]);
    expect(app.visitors?.ok && app.visitors.data).toEqual([]);
    expect(app.apps?.ok && app.apps.data.map((x) => x.platform).sort()).toEqual(["android", "ios"]);
    expect(app.usage?.ok && app.usage.data).toHaveLength(2);
    expect(app.activity?.ok && app.activity.data.map((m) => m.key)).toEqual(["orders"]);

    const hotel = await loadProject(c, fc, C_PROJECT_HOTEL, "7");
    expect(hotel.state === "ok" && hotel.days).toBe(7);
    expect(hotel.state === "ok" && hotel.visitors?.ok && hotel.visitors.data.map((v) => v.host)).toEqual(["treci-primjer.example"]);
    expect(hotel.state === "ok" && hotel.activity?.ok && hotel.activity.data.map((m) => m.key)).toEqual(["requests", "table_bookings"]);
    const guest = await loadProject(c, fc, C_PROJECT_APP, undefined);
    expect(guest.state === "ok" && guest.project.stage).toBe("paused");
    expect(guest.state === "ok" && guest.apps?.ok && guest.apps.data[0]).toMatchObject({ rating: null, version: null, activeDevices: null });
  });

  it("Bereiche, die ein Kunde nicht hat, werden nicht abgefragt", async () => {
    // B: keine Apps, keine Geschäftszahlen
    const overview = await loadOverview(b, fb);
    expect(overview.apps).toBeNull();
    const project = await loadProject(b, fb, B_PROJECT, undefined);
    expect(project.state === "ok" && project.apps).toBeNull();
    expect(project.state === "ok" && project.activity).toBeNull();
    expect(project.state === "ok" && project.usage).toBeNull();
    // ohne /me (features unbekannt): nur Überblick und Projekte
    const bare = await loadOverview(a, null);
    expect(bare.overview.ok && bare.projects.ok).toBe(true);
    expect([bare.websites, bare.apps, bare.visitors]).toEqual([null, null, null]);
    const bareProject = await loadProject(a, null, A_PROJECT_WEB, undefined);
    expect(bareProject.state === "ok" && [bareProject.websites, bareProject.apps, bareProject.visitors, bareProject.usage, bareProject.activity]).toEqual([null, null, null, null, null]);
  });
});

describe("Angaben aus der Adresse", () => {
  it("unbekannter Zeitraum, verformte Kennung, verformter Monat: gibt es nicht", async () => {
    for (const days of ["8", "365", "abc", "7;", "-30", "30.0", ["7", "30"]]) {
      expect((await loadVisitors(a, days, undefined)).state, String(days)).toBe("not_found");
      expect((await loadUptime(a, days)).state, String(days)).toBe("not_found");
      expect((await loadProject(a, fa, A_PROJECT_WEB, days)).state, String(days)).toBe("not_found");
    }
    // 180 Tage gibt es bei den Besuchen, nicht bei Erreichbarkeit und Projekt
    expect((await loadVisitors(a, "180", undefined)).state).toBe("ok");
    expect((await loadUptime(a, "180")).state).toBe("not_found");
    expect((await loadProject(a, fa, A_PROJECT_WEB, "180")).state).toBe("not_found");
    for (const site of ["", "../x", "a b", "<x>", ["a", "b"]]) expect((await loadVisitors(a, undefined, site)).state, String(site)).toBe("not_found");
    for (const id of ["", "../x", "gibt-es-nicht", "a".repeat(80), undefined]) expect((await loadProject(a, fa, id, undefined)).state, String(id)).toBe("not_found");
    for (const month of ["", "2026-13", "2026-1", "2026-10-01", "../2026-10", "1999-01", ["2026-10"]]) {
      expect((await loadReports(a, month)).state, String(month)).toBe("not_found");
    }
  });

  it("Vorgaben: 30 Tage, erste Website, neuester Monat", async () => {
    const visitors = await loadVisitors(c, undefined, undefined);
    expect(visitors.state === "ok" && [visitors.days, visitors.site.siteId, visitors.site.daily.length]).toEqual([30, C_SITE_HOTEL, 30]);
    expect(visitors.state === "ok" && visitors.sites.map((s) => s.host)).toEqual(["treci-primjer.example", "shop.treci-primjer.example"]);
    const week = await loadVisitors(c, "7", C_SITE_SHOP);
    expect(week.state === "ok" && [week.days, week.site.daily.length]).toEqual([7, 7]);
    // „heute“ und Einzelheiten gehören zur gewählten Website
    expect(week.state === "ok" && week.today.ok && week.today.data.entry?.siteId).toBe(C_SITE_SHOP);
    expect(week.state === "ok" && week.detail.ok && week.detail.data.host).toBe("shop.treci-primjer.example");
    const uptime = await loadUptime(c, undefined);
    expect(uptime.state === "ok" && [uptime.days, uptime.uptime.monitors.length, uptime.uptime.monitors[0]?.daily.length]).toEqual([30, 2, 30]);
    const reports = await loadReports(c, undefined);
    expect(reports.state === "ok" && reports.month).toBe(reports.state === "ok" ? reports.months[0] : "");
    // Monate: neueste zuerst, alle in der Form JJJJ-MM
    if (reports.state === "ok") {
      expect([...reports.months].sort().reverse()).toEqual(reports.months);
      expect(reports.months.every((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))).toBe(true);
    }
  });
});

describe("Monatsbericht und PDF", () => {
  it("der Beispielbericht hat die Form des Control Centers und nur Daten des eigenen Kunden", async () => {
    const reports = await loadReports(c, undefined);
    expect(reports.state === "ok" && reports.report.ok).toBe(true);
    if (reports.state !== "ok" || !reports.report.ok) return;
    const view = readReport(reports.report.data);
    expect(view.month).toBe(reports.month);
    expect(view.hasDetails).toBe(true);
    expect(view.projects.map((p) => p.name)).toEqual(["Hotel site", "Online shop", "Guest app"]);
    expect(view.monitors.map((m) => m.name)).toEqual(["treci-primjer.example", "shop.treci-primjer.example"]);
    expect(view.overallUptimePercent).toBeGreaterThan(99);
    expect(view.overallUptimePercent).toBeLessThanOrEqual(100);
    // die Zahlen passen zusammen
    expect(view.downtimeMinutes).toBe(view.monitors.reduce((sum, m) => sum + (m.downtimeMinutes ?? 0), 0));
    expect(view.incidents).toHaveLength(view.monitors.filter((m) => (m.downtimeMinutes ?? 0) > 0).length);
    for (const incident of view.incidents) {
      expect(incident.startedAt.slice(0, 7) <= reports.month || incident.startedAt >= view.periodStart!).toBe(true);
      expect(incident.minutes).toBeGreaterThan(0);
    }
    expect(view.traffic.map((t) => t.domain)).toEqual(["treci-primjer.example", "shop.treci-primjer.example"]);
    expect(view.traffic.every((t) => (t.pageViews ?? 0) > 0 && (t.mitigated ?? 0) <= (t.securityEvents ?? 0))).toBe(true);
    expect(view.speed.map((s) => s.name)).toEqual(["treci-primjer.example"]);
    expect(view.apps).toEqual([{ name: "Guest app", platform: "android", version: null, reviews: 0, avgRating: null }]);
    // derselbe Monat liefert immer denselben Bericht
    fresh();
    const again = await loadReports(c, reports.month);
    expect(again.state === "ok" && again.report.ok && readReport(again.report.data)).toEqual(view);
    // verschiedene Monate unterscheiden sich
    const older = await loadReports(c, reports.months[5]);
    expect(older.state === "ok" && older.report.ok && readReport(older.report.data).periodStart).not.toBe(view.periodStart);
  });

  it("PDF: Monat streng JJJJ-MM, Sprache nur me|en|de, Vorgabe ist die Sprache des Kontos", async () => {
    const month = (await a.getReports()).months[0] ?? "";
    const ok = await loadReportPdf(a, month, null, "me");
    expect(ok).toMatchObject({ ok: true, month, lang: "me" });
    expect(await loadReportPdf(a, month, "de", "me")).toMatchObject({ ok: true, lang: "de" });
    for (const bad of ["2026-13", "26-10", "../2026-10", "2026-10.pdf", "", undefined, ["2026-10"]]) {
      expect(await loadReportPdf(a, bad, "me", "me"), String(bad)).toEqual({ ok: false, field: "month" });
    }
    for (const bad of ["fr", "ME", "", "de,en", ["de"]]) {
      expect(await loadReportPdf(a, month, bad, "me"), String(bad)).toEqual({ ok: false, field: "lang" });
    }
  });

  it("Antwort des Route-Handlers: PDF als Anhang, nie zwischengespeichert, Name aus dem geprüften Monat", async () => {
    const month = (await a.getReports()).months[0] ?? "";
    const reply = await reportPdfResponse(a, month, "en", "me");
    expect(reply).toBeInstanceOf(Response);
    if (!(reply instanceof Response)) return;
    expect(reply.status).toBe(200);
    expect(reply.headers.get("content-type")).toBe("application/pdf");
    expect(reply.headers.get("content-disposition")).toBe(`attachment; filename="izvjestaj-${month}.pdf"`);
    expect(reply.headers.get("cache-control")).toBe("private, no-store");
    expect(reply.headers.get("x-content-type-options")).toBe("nosniff");
    const bytes = new Uint8Array(await reply.arrayBuffer());
    expect(Number(reply.headers.get("content-length"))).toBe(bytes.byteLength);
    const text = Buffer.from(bytes).toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    // das PDF gehört dem angemeldeten Kunden und ist in der gewünschten Sprache
    expect(text).toContain("K-9001 \\(en\\)");
    expect(text).not.toContain("K-9003");
    // nirgends eine Adresse des Control Centers
    for (const value of [...reply.headers.values(), text]) expect(value).not.toMatch(/127\.0\.0\.1|:4100|api\/portal|cpk_|cps_/);

    expect(await reportPdfResponse(a, "2026-1", "me", "me")).toEqual({ invalid: "month" });
    expect(await reportPdfResponse(a, month, "xx", "me")).toEqual({ invalid: "lang" });
    // fremder Monat: Fehler der Datenschicht, den der Rahmen der API in 404 übersetzt
    const foreign = (await c.getReports()).months[9] ?? "";
    await expect(reportPdfResponse(a, foreign, "me", "me")).rejects.toBeInstanceOf(CcError);
    await expect(reportPdfResponse(a, foreign, "me", "me")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("Fälle der Schnittstelle (APEX_CC_MOCK_CASE)", () => {
  it("Störung (500, 429, Zeitlimit): jede Seite bleibt stehen und meldet „nicht erreichbar“ – ohne Zahlen", async () => {
    for (const mockCase of ["error", "rate_limited", "timeout"]) {
      process.env.APEX_CC_MOCK_CASE = mockCase;
      fresh();
      const overview = await loadOverview(a, fa);
      expect(overview.overview.ok, mockCase).toBe(false);
      expect(overview.projects.ok).toBe(false);
      expect(overview.websites?.ok).toBe(false);
      expect((await loadProject(a, fa, A_PROJECT_WEB, undefined)).state).toBe("unavailable");
      expect((await loadVisitors(a, undefined, undefined)).state).toBe("unavailable");
      expect((await loadUptime(a, undefined)).state).toBe("unavailable");
      expect((await loadReports(a, undefined)).state).toBe("unavailable");
      const domains = await loadDomains(a);
      expect([domains.domains.ok, domains.maintenance.ok]).toEqual([false, false]);
      // eine Störung macht aus einer falschen Angabe keine richtige
      expect((await loadVisitors(a, "8", undefined)).state).toBe("not_found");
      expect((await loadReports(a, "2026-13")).state).toBe("not_found");
      await expect(reportPdfResponse(a, "2026-10", "me", "me")).rejects.toBeInstanceOf(CcError);
    }
    delete process.env.APEX_CC_MOCK_CASE;
    fresh();
    expect((await loadOverview(a, fa)).overview.ok).toBe(true);
  });

  it("empty: leere Listen – keine Projekte, keine Websites, keine Monate, und nirgends eine erfundene Zahl", async () => {
    process.env.APEX_CC_MOCK_CASE = "empty";
    fresh();
    const overview = await loadOverview(a, fa);
    expect(overview.projects.ok && overview.projects.data.items).toEqual([]);
    expect(overview.overview.ok && overview.overview.data.uptime30dPercent).toBeNull();
    expect(overview.overview.ok && visitorsSummary(overview.overview.data.visitors)).toEqual({ state: "off" });
    expect((await loadVisitors(a, undefined, undefined)).state).toBe("off");
    // ohne Websites gibt es auch die sonst eigene Website nicht mehr
    expect((await loadVisitors(a, undefined, A_SITE)).state).toBe("not_found");
    const uptime = await loadUptime(a, undefined);
    expect(uptime.state === "ok" && [uptime.uptime.monitors, uptime.uptime.incidents]).toEqual([[], []]);
    const domains = await loadDomains(a);
    expect(domains.domains.ok && domains.domains.data.items).toEqual([]);
    expect(domains.maintenance.ok && domains.maintenance.data).toEqual({ upcoming: [], past: [] });
    expect((await loadReports(a, undefined)).state).toBe("empty");
    expect((await loadProject(a, fa, A_PROJECT_WEB, undefined)).state).toBe("not_found");
    delete process.env.APEX_CC_MOCK_CASE;
    fresh();
  });

  it("visitors_null: keine Besucherzählung – die Seite sagt „nicht eingerichtet“, nie 0", async () => {
    process.env.APEX_CC_MOCK_CASE = "visitors_null";
    fresh();
    const overview = await loadOverview(a, fa);
    expect(overview.overview.ok && overview.overview.data.visitors).toBeNull();
    expect(overview.overview.ok && visitorsSummary(overview.overview.data.visitors).state).toBe("off");
    expect(overview.websites?.ok && overview.websites.data.items[0]?.visits7d).toBeNull();
    expect(overview.visitors?.ok && overview.visitors.data.sites).toEqual([]);
    expect(await loadVisitors(a, undefined, undefined)).toEqual({ state: "off", days: 30 });
    expect(await loadVisitors(a, "90", undefined)).toEqual({ state: "off", days: 90 });
    const project = await loadProject(a, fa, A_PROJECT_WEB, undefined);
    expect(project.state === "ok" && project.visitors?.ok && project.visitors.data).toEqual([]);
    expect(project.state === "ok" && project.websites?.ok && project.websites.data[0]?.visits7d).toBeNull();
    delete process.env.APEX_CC_MOCK_CASE;
    fresh();
  });

  it("eu_excluded: der Hinweis „ohne Besucher aus der EU“ kommt auf jeder Seite an", async () => {
    process.env.APEX_CC_MOCK_CASE = "eu_excluded";
    fresh();
    const overview = await loadOverview(a, fa);
    expect(overview.overview.ok && visitorsSummary(overview.overview.data.visitors)).toMatchObject({ state: "on", euExcluded: true });
    const visitors = await loadVisitors(a, undefined, undefined);
    expect(visitors.state === "ok" && visitors.site.euExcluded).toBe(true);
    expect(visitors.state === "ok" && visitors.detail.ok && visitors.detail.data.euExcluded).toBe(true);
    expect(visitors.state === "ok" && visitors.today.ok && visitors.today.data.entry?.euExcluded).toBe(true);
    const project = await loadProject(a, fa, A_PROJECT_WEB, undefined);
    expect(project.state === "ok" && project.visitors?.ok && project.visitors.data[0]?.euExcluded).toBe(true);
    delete process.env.APEX_CC_MOCK_CASE;
    fresh();
  });

  it("site_down: Ampel rot mit „seit“, laufender Ausfall ohne Ende auf der Seite Dostupnost", async () => {
    process.env.APEX_CC_MOCK_CASE = "site_down";
    fresh();
    const overview = await loadOverview(a, fa);
    expect(overview.overview.ok && overview.overview.data.status).toBe("down");
    const down = overview.overview.ok ? overview.overview.data.websites.down : [];
    expect(down).toHaveLength(1);
    expect(down[0]?.name).toBe("test-doo.example");
    expect(Date.parse(down[0]?.since ?? "")).toBeLessThan(Date.now());
    expect(overview.websites?.ok && overview.websites.data.items[0]).toMatchObject({ status: "down" });
    const uptime = await loadUptime(a, undefined);
    expect(uptime.state === "ok" && uptime.uptime.incidents[0]).toMatchObject({ monitor: "test-doo.example", endedAt: null, minutes: null });
    const project = await loadProject(a, fa, A_PROJECT_WEB, undefined);
    expect(project.state === "ok" && project.websites?.ok && project.websites.data[0]?.downSince).toBeTruthy();
    delete process.env.APEX_CC_MOCK_CASE;
    fresh();
  });

  it("Zugang gesperrt (401): nichts wird geladen, alle Sitzungen des Kontos enden", async () => {
    const { user } = await registerUser("test", { name: "Gesperrt Test" });
    const panel = panelFor(user);
    expect((await loadOverview(panel, fa)).overview.ok).toBe(true);
    process.env.APEX_CC_MOCK_CASE = "unauthorized";
    fresh();
    // Seiten leiten dann zur Anmeldung weiter (redirect wirft) – es kommt keine Seite mit Daten zurück
    await expect(loadOverview(panel, fa)).rejects.toThrow();
    await expect(loadVisitors(panel, undefined, undefined)).rejects.toThrow();
    await expect(reportPdfResponse(panel, "2026-10", "me", "me")).rejects.toMatchObject({ code: "unauthorized" });
    delete process.env.APEX_CC_MOCK_CASE;
    fresh();
  });
});

describe("Startseite: „Čeka na tebe“ aus den echten Beispieldaten", () => {
  it("A: Angebot, Freigabe, ungelesene Nachricht; B und C: nur, was sie haben", async () => {
    const overviewA = await loadOverview(a, fa);
    expect(overviewA.overview.ok && waitingItems(overviewA.overview.data, fa).map((w) => [w.kind, w.count])).toEqual([
      ["offers", 1],
      ["approvals", 1],
      ["messages", 1],
    ]);
    const overviewB = await loadOverview(b, fb);
    expect(overviewB.overview.ok && waitingItems(overviewB.overview.data, fb).map((w) => w.kind)).toEqual(["messages"]);
    const overviewC = await loadOverview(c, fc);
    expect(overviewC.overview.ok && waitingItems(overviewC.overview.data, fc)).toEqual([]);
    // C: Domain läuft in 9 Tagen ab → Hinweis; noch keine Rechnung → null, nicht „0 offen“
    expect(overviewC.overview.ok && overviewC.overview.data).toMatchObject({ status: "warning", invoices: null, nextExpiry: { kind: "domain", days: 9 } });
  });
});
