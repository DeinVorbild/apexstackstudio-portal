import { describe, expect, it } from "vitest";
import {
  averagePerDay,
  daysLeft,
  downtimeMinutes,
  downtimeOf,
  expiryTone,
  incidentViews,
  isKnownMetric,
  metricsOf,
  pagesPerVisit,
  scoreTone,
  uptimeTone,
  visitorsSummary,
  visitsPerDay,
  waitingItems,
} from "@/components/panel/read/logic";
import {
  PROJECT_RANGES,
  UPTIME_RANGES,
  VISITOR_RANGES,
  parseLang,
  parseMonth,
  parseProjectId,
  parseRange,
  parseSiteId,
  withQuery,
} from "@/components/panel/read/params";
import { readReport } from "@/components/panel/read/report";
import type { PortalFeatures, PortalOverview } from "@/server/cc/types";

/**
 * Regeln der lesenden Bereiche: `null` heißt „nicht eingerichtet / keine Daten“ und wird nie zu 0;
 * Angaben aus der Adresse werden streng geprüft; der Monatsbericht wird Feld für Feld gelesen.
 */

const ALL: PortalFeatures = {
  websites: true,
  visitors: true,
  uptime: true,
  domains: true,
  apps: true,
  invoices: true,
  reports: true,
  chat: true,
  files: true,
  offers: true,
  approvals: true,
  activity: true,
};

const OVERVIEW: PortalOverview = {
  asOf: "2026-11-15T10:00:00.000Z",
  status: "ok",
  websites: { total: 1, up: 1, down: [] },
  uptime30dPercent: 99.984,
  visitors: { today: 42, last7Days: 1148, previous7Days: 1025, last30Days: 4812, euExcluded: false },
  invoices: { openCount: 1, openCents: 48_400, overdueCount: 0, currency: "EUR" },
  nextExpiry: null,
  nextMaintenance: null,
  chat: { unread: 2 },
  offers: { openCount: 1 },
  approvals: { pendingCount: 3 },
};

describe("null ist nie 0", () => {
  it("Besucher: ohne Zählung gibt es keine Zahlen – auch keine 0", () => {
    const off = visitorsSummary(null);
    expect(off).toEqual({ state: "off" });
    expect(JSON.stringify(off)).not.toContain("0");
    // eine echte 0 (Zählung läuft, niemand kam) ist dagegen ein Wert
    const zero = visitorsSummary({ today: 0, last7Days: 0, previous7Days: 0, last30Days: 0, euExcluded: false });
    expect(zero).toMatchObject({ state: "on", today: 0, last7Days: 0, last30Days: 0, change: { trend: "none", percent: null } });
  });

  it("Besucher: Vergleich zur Vorwoche und Hinweis „ohne EU“ kommen aus den Daten", () => {
    expect(visitorsSummary(OVERVIEW.visitors)).toEqual({
      state: "on",
      today: 42,
      last7Days: 1148,
      last30Days: 4812,
      change: { trend: "up", percent: 12, diff: 123 },
      euExcluded: false,
    });
    expect(visitorsSummary({ today: 1, last7Days: 50, previous7Days: 100, last30Days: 200, euExcluded: true })).toMatchObject({
      change: { trend: "down", percent: 50 },
      euExcluded: true,
    });
  });

  it("Erreichbarkeit, Resttage, Noten: null bleibt „keine Angabe“", () => {
    expect(uptimeTone(null)).toBe("none");
    expect(uptimeTone(Number.NaN)).toBe("none");
    expect(expiryTone(null)).toBe("none");
    expect(scoreTone(null)).toBe("none");
    expect(daysLeft(null, Date.now())).toBeNull();
    expect(daysLeft("kaputt", Date.now())).toBeNull();
    expect(pagesPerVisit(0, 0)).toBeNull();
    expect(averagePerDay([])).toBeNull();
  });

  it("Monatsbericht: fehlende Felder bleiben null, nie 0", () => {
    const report = readReport({
      month: "2026-10",
      customer: { number: "K-1", name: "X", language: "me" },
      monitors: [{ name: "a.example", url: "https://a.example/" }],
      traffic: [{ domain: "a.example", pageViews: "viele", mitigated: null }],
      apps: [{ name: "App", platform: "ios" }],
      speed: [{ name: "a.example", performance: 91 }],
    });
    expect(report.overallUptimePercent).toBeNull();
    expect(report.monitors[0]).toEqual({ name: "a.example", url: "https://a.example/", uptimePercent: null, avgLatencyMs: null, incidents: null, downtimeMinutes: null });
    expect(report.traffic[0]).toMatchObject({ pageViews: null, mitigated: null, requests: null, cachedPercent: null });
    expect(report.apps[0]).toMatchObject({ version: null, reviews: null, avgRating: null });
    expect(report.speed[0]).toMatchObject({ performance: 91, seo: null, lcpMs: null, measuredAt: null });
    // ohne Liste der Ausfälle ist die Ausfallzeit unbekannt – nicht „0 Minuten“
    expect(report.downtimeMinutes).toBeNull();
    // eine vorhandene, leere Liste heißt dagegen wirklich: kein Ausfall
    expect(readReport({ incidents: [] }).downtimeMinutes).toBe(0);
  });
});

describe("Erreichbarkeit einordnen", () => {
  it("99,9 % in 30 Tagen sind etwa 43 Minuten", () => {
    expect(downtimeMinutes(99.9, 30)).toBe(43);
    expect(downtimeMinutes(99.5, 30)).toBe(216);
    expect(downtimeMinutes(99, 30)).toBe(432);
    expect(downtimeMinutes(100, 30)).toBe(0);
    expect(downtimeMinutes(99.9, 7)).toBe(10);
    expect(downtimeMinutes(99.9, 90)).toBe(130);
    // ein Tag mit 7 Minuten Ausfall
    expect(downtimeMinutes(((1440 - 7) / 1440) * 100, 1)).toBe(7);
    expect(downtimeMinutes(120, 30)).toBe(0);
    expect(downtimeMinutes(-5, 1)).toBe(1440);
  });

  it("Farbe eines Tages: voll erreichbar, kurzer Ausfall, längerer Ausfall", () => {
    expect(uptimeTone(100)).toBe("ok");
    expect(uptimeTone(99.514)).toBe("warn"); // 7 Minuten
    expect(uptimeTone(99)).toBe("warn");
    expect(uptimeTone(98.19)).toBe("bad"); // 26 Minuten
    expect(uptimeTone(0)).toBe("bad");
  });

  it("Ausfälle: laufender zuerst, Dauer des laufenden zählt bis jetzt, sonst neueste zuerst", () => {
    const now = Date.parse("2026-11-15T10:12:00.000Z");
    const views = incidentViews(
      [
        { monitor: "a.example", startedAt: "2026-11-06T02:14:00.000Z", endedAt: "2026-11-06T02:21:00.000Z", minutes: 7 },
        { monitor: "b.example", startedAt: "2026-11-15T10:00:00.000Z", endedAt: null, minutes: null },
        { monitor: "a.example", startedAt: "2026-11-10T08:00:00.000Z", endedAt: "2026-11-10T08:30:00.000Z", minutes: null },
      ],
      now,
    );
    expect(views.map((v) => [v.monitor, v.ongoing, v.minutes])).toEqual([
      ["b.example", true, 12],
      ["a.example", false, 30],
      ["a.example", false, 7],
    ]);
    expect(downtimeOf(views, "a.example")).toEqual({ count: 2, minutes: 37 });
    expect(downtimeOf(views, "b.example")).toEqual({ count: 1, minutes: 12 });
    expect(downtimeOf(views, "fremd.example")).toEqual({ count: 0, minutes: 0 });
    expect(incidentViews([], now)).toEqual([]);
  });
});

describe("Ablaufdaten und Noten", () => {
  const now = Date.parse("2026-11-15T10:00:00.000Z");

  it("Resttage: Tag in Kalendertagen, Zeitpunkt in vollen Tagen; Vergangenes ist negativ", () => {
    expect(daysLeft("2026-11-24", now)).toBe(9);
    expect(daysLeft("2026-11-15", now)).toBe(0);
    expect(daysLeft("2026-11-13", now)).toBe(-2);
    expect(daysLeft("2026-12-03T23:59:00.000Z", now)).toBe(18);
    expect(daysLeft("2026-11-15T09:00:00.000Z", now)).toBe(-1);
  });

  it("Hinweis ab 14 Tagen, abgelaufen ist rot", () => {
    expect(expiryTone(212)).toBe("ok");
    expect(expiryTone(15)).toBe("ok");
    expect(expiryTone(14)).toBe("warn");
    expect(expiryTone(0)).toBe("warn");
    expect(expiryTone(-1)).toBe("bad");
  });

  it("PageSpeed: ab 90 gut, ab 50 ausbaufähig, darunter schwach", () => {
    expect(scoreTone(100)).toBe("ok");
    expect(scoreTone(90)).toBe("ok");
    expect(scoreTone(89)).toBe("warn");
    expect(scoreTone(50)).toBe("warn");
    expect(scoreTone(49)).toBe("bad");
    expect(scoreTone(0)).toBe("bad");
  });
});

describe("„Čeka na tebe“", () => {
  it("zeigt nur Bereiche, die der Kunde hat, und nur mit einer Zahl über 0", () => {
    expect(waitingItems(OVERVIEW, ALL)).toEqual([
      { kind: "offers", count: 1, href: "/ponude-i-racuni" },
      { kind: "approvals", count: 3, href: "/odobrenja" },
      { kind: "messages", count: 2, href: "/poruke" },
    ]);
    expect(waitingItems(OVERVIEW, { ...ALL, offers: false, approvals: false })).toEqual([{ kind: "messages", count: 2, href: "/poruke" }]);
    expect(waitingItems(OVERVIEW, { ...ALL, chat: false, offers: false, approvals: false })).toEqual([]);
    expect(waitingItems({ ...OVERVIEW, chat: { unread: 0 }, offers: { openCount: 0 }, approvals: { pendingCount: 0 } }, ALL)).toEqual([]);
    expect(waitingItems({ ...OVERVIEW, chat: null, offers: null, approvals: undefined }, ALL)).toEqual([]);
    // ohne /me (Daten nicht erreichbar) wird nichts verlinkt
    expect(waitingItems(OVERVIEW, null)).toEqual([]);
  });
});

describe("Besucher und Geschäftszahlen", () => {
  it("Besuche je Tag über alle Websites, nach Tagen geordnet", () => {
    const sum = visitsPerDay({
      days: 2,
      sites: [
        { siteId: "a", host: "a.example", projectId: null, euExcluded: false, totals: { visits: 30, pageViews: 60, visitsPrev: 0, pageViewsPrev: 0 }, daily: [{ day: "2026-11-14", visits: 10, pageViews: 20 }, { day: "2026-11-15", visits: 20, pageViews: 40 }] },
        { siteId: "b", host: "b.example", projectId: null, euExcluded: false, totals: { visits: 3, pageViews: 3, visitsPrev: 0, pageViewsPrev: 0 }, daily: [{ day: "2026-11-15", visits: 2, pageViews: 2 }, { day: "2026-11-14", visits: 1, pageViews: 1 }] },
      ],
    });
    expect(sum).toEqual([{ day: "2026-11-14", visits: 11 }, { day: "2026-11-15", visits: 22 }]);
    expect(visitsPerDay({ days: 7, sites: [] })).toEqual([]);
  });

  it("Seiten je Besuch und Durchschnitt", () => {
    expect(pagesPerVisit(100, 240)).toBeCloseTo(2.4);
    expect(averagePerDay([10, 20, 30])).toBe(20);
  });

  it("bekannte Schlüssel übersetzt das Panel, unbekannte erscheinen mit ihrem Namen", () => {
    for (const key of ["rides", "orders", "fault_reports", "requests"]) expect(isKnownMetric(key)).toBe(true);
    for (const key of ["table_bookings", "Rides", "", "__proto__"]) expect(isKnownMetric(key)).toBe(false);
    const activity = {
      days: 30,
      projects: [
        { projectId: "p1", project: "Eins", metrics: [{ key: "orders", name: "Narudžbe", total: 5, totalPrevious: 4, daily: [] }] },
        { projectId: "p2", project: "Zwei", metrics: [{ key: "table_bookings", name: "Table bookings", total: 9, totalPrevious: 0, daily: [] }] },
      ],
    };
    expect(metricsOf(activity, "p2").map((m) => m.name)).toEqual(["Table bookings"]);
    expect(metricsOf(activity, "p3")).toEqual([]);
  });
});

describe("Angaben aus der Adresse werden streng geprüft", () => {
  it("Zeitraum: nur die angebotenen Werte, nur als reine Zahl", () => {
    expect(parseRange(undefined, VISITOR_RANGES, 30)).toBe(30);
    for (const d of [7, 30, 90, 180]) expect(parseRange(String(d), VISITOR_RANGES, 30)).toBe(d);
    for (const d of [7, 30, 90]) expect(parseRange(String(d), UPTIME_RANGES, 30)).toBe(d);
    expect(parseRange("180", UPTIME_RANGES, 30)).toBeNull();
    expect(parseRange("180", PROJECT_RANGES, 30)).toBeNull();
    for (const bad of ["", "0", "8", "31", "365", "-7", "7.0", "07", "7 ", " 7", "7d", "abc", "1e1", "0x1e", "30;DROP", "９０", "Infinity", "NaN"]) {
      expect(parseRange(bad, VISITOR_RANGES, 30), `„${bad}“`).toBeNull();
    }
    // doppelt angegeben (?dana=7&dana=30) ist keine gültige Angabe
    expect(parseRange(["7", "30"], VISITOR_RANGES, 30)).toBeNull();
  });

  it("Website-Kennung und Projekt-Kennung: nur Buchstaben, Ziffern, - und _", () => {
    expect(parseSiteId(undefined)).toBeUndefined();
    expect(parseSiteId("50000000000040008000000000000001")).toBe("50000000000040008000000000000001");
    expect(parseProjectId("a0000000-0000-4000-8000-000000000001")).toBe("a0000000-0000-4000-8000-000000000001");
    for (const bad of ["", " ", "../etc", "a/b", "a b", "a?b", "a%2Fb", "<script>", "a".repeat(65), "-anfang", "ä", "a\nb"]) {
      expect(parseSiteId(bad), `„${bad}“`).toBeNull();
      expect(parseProjectId(bad), `„${bad}“`).toBeNull();
    }
    expect(parseSiteId(["a", "b"])).toBeNull();
    expect(parseProjectId(undefined)).toBeNull();
    expect(parseProjectId(["a"])).toBeNull();
  });

  it("Monat streng JJJJ-MM, Sprache nur me|en|de", () => {
    expect(parseMonth(undefined)).toBeUndefined();
    expect(parseMonth("2026-10")).toBe("2026-10");
    expect(parseMonth("2026-01")).toBe("2026-01");
    for (const bad of ["", "2026-13", "2026-00", "2026-1", "26-10", "2026/10", "2026-10-01", "2026-10 ", "../2026-10", "2026-1o", "oktober"]) {
      expect(parseMonth(bad), `„${bad}“`).toBeNull();
    }
    expect(parseMonth(["2026-10"])).toBeNull();
    expect(parseLang(undefined)).toBeUndefined();
    expect(parseLang(null)).toBeUndefined();
    for (const lang of ["me", "en", "de"]) expect(parseLang(lang)).toBe(lang);
    for (const bad of ["", "ME", "sr", "fr", "de-DE", "me,en", "../de"]) expect(parseLang(bad), `„${bad}“`).toBeNull();
    expect(parseLang(["de"])).toBeNull();
  });

  it("Adressen der Umschalter: Vorgaben entfallen, Werte werden kodiert", () => {
    expect(withQuery("/posjete", { sajt: null, dana: null })).toBe("/posjete");
    expect(withQuery("/posjete", { sajt: "abc", dana: 90 })).toBe("/posjete?sajt=abc&dana=90");
    expect(withQuery("/izvjestaji", { mjesec: "2026-10" })).toBe("/izvjestaji?mjesec=2026-10");
    expect(withQuery("/x", { a: "b&c=d e" })).toBe("/x?a=b%26c%3Dd+e");
    expect(withQuery("/x", { a: undefined, b: "" })).toBe("/x");
  });
});

describe("Monatsbericht wird Feld für Feld gelesen", () => {
  it("liest den Bericht in der Form des Control Centers", () => {
    const report = readReport({
      month: "2026-10",
      periodStart: "2026-09-30T22:00:00.000Z",
      periodEnd: "2026-10-31T23:00:00.000Z",
      customer: { id: "geheim", number: "K-9001", name: "Test d.o.o.", email: "x@y.example", language: "me" },
      projects: [{ name: "Web-sajt", type: "website", domain: "test-doo.example" }],
      monitors: [{ name: "test-doo.example", url: "https://test-doo.example/", checks: 44640, uptimePercent: 99.98, avgLatencyMs: 182, incidents: 1, downtimeMinutes: 7 }],
      overallUptimePercent: 99.98,
      incidents: [{ monitor: "test-doo.example", startedAt: "2026-10-06T02:14:00.000Z", endedAt: "2026-10-06T02:21:00.000Z", minutes: 7, error: "ECONNREFUSED 10.0.0.5:443" }],
      maintenance: [{ project: "Web-sajt", title: "Redovno održavanje", status: "completed", startsAt: "2026-10-15T02:00:00.000Z", endsAt: "2026-10-15T02:40:00.000Z" }],
      domains: [{ name: "test-doo.example", expiresAt: "2027-06-15T00:00:00.000Z", sslValidTo: null }],
      traffic: [{ domain: "test-doo.example", requests: 100_000, uniques: 4000, pageViews: 9000, securityEvents: 50, mitigated: 45, cachedPercent: 76 }],
      apps: [{ name: "Test aplikacija", platform: "ios", version: "1.0.1", reviews: 3, avgRating: 4.67 }],
      speed: [{ name: "test-doo.example", url: "https://test-doo.example/", performance: 91, accessibility: 96, bestPractices: 100, seo: 100, lcpMs: 2100, measuredAt: "2026-10-29T05:00:00.000Z" }],
    });
    expect(report.month).toBe("2026-10");
    expect(report.hasDetails).toBe(true);
    expect(report.overallUptimePercent).toBe(99.98);
    expect(report.downtimeMinutes).toBe(7);
    expect(report.monitors).toHaveLength(1);
    expect(report.traffic[0]).toMatchObject({ pageViews: 9000, mitigated: 45 });
    expect(report.apps[0]).toMatchObject({ reviews: 3, avgRating: 4.67 });
    expect(report.domains[0]).toEqual({ name: "test-doo.example", expiresAt: "2027-06-15T00:00:00.000Z", sslValidTo: null });
    // technische Fehlertexte und interne Angaben erreichen die Ansicht nie
    const text = JSON.stringify(report);
    for (const secret of ["ECONNREFUSED", "10.0.0.5", "geheim", "x@y.example", "checks"]) expect(text).not.toContain(secret);
  });

  it("kommt mit allem zurecht, was kommt: anderes, Kaputtes, Leeres", () => {
    for (const raw of [null, undefined, 42, "Bericht", [], {}, { monitors: "nein" }, { incidents: [null, 5, "x", {}] }, { projects: [{ id: 1 }] }]) {
      const report = readReport(raw);
      expect(report.hasDetails, JSON.stringify(raw)).toBe(false);
      expect(report.monitors).toEqual([]);
      expect(report.incidents).toEqual([]);
      expect(report.overallUptimePercent).toBeNull();
    }
    const odd = readReport({
      month: "kaputt",
      overallUptimePercent: "99",
      monitors: [{ name: "", uptimePercent: 99 }, { name: "a.example", uptimePercent: "99", avgLatencyMs: Number.NaN }],
      incidents: [{ monitor: "a.example", startedAt: "kein Datum" }, { monitor: "a.example", startedAt: "2026-10-06T02:14:00.000Z", endedAt: "auch keins", minutes: "7" }],
      traffic: [{ domain: 5 }],
    });
    expect(odd.month).toBeNull();
    expect(odd.overallUptimePercent).toBeNull();
    expect(odd.monitors).toEqual([{ name: "a.example", url: null, uptimePercent: null, avgLatencyMs: null, incidents: null, downtimeMinutes: null }]);
    expect(odd.incidents).toEqual([{ monitor: "a.example", startedAt: "2026-10-06T02:14:00.000Z", endedAt: null, minutes: null }]);
    expect(odd.traffic).toEqual([]);
    expect(odd.hasDetails).toBe(true);
  });

  it("nur Zugesagtes (Monat, Kunde, Projekte): keine Einzelheiten, aber die Projekte", () => {
    const thin = readReport({ month: "2026-10", customer: { number: "K-1", name: "X", language: "me" }, projects: [{ id: "p1", name: "Web-sajt" }] });
    expect(thin.hasDetails).toBe(false);
    expect(thin.projects).toEqual([{ name: "Web-sajt", type: null, domain: null }]);
  });
});
