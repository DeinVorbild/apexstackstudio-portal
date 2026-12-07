import { beforeAll, describe, expect, it } from "vitest";
import { CcError, panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { setMockUserStatus } from "@/server/cc/mock/adapter";
import {
  appsSchema,
  chatSchema,
  chatUpdatesSchema,
  domainsSchema,
  filesSchema,
  invoicesSchema,
  maintenanceSchema,
  meSchema,
  overviewSchema,
  projectsSchema,
  reportSchema,
  reportsSchema,
  uptimeSchema,
  visitorDetailSchema,
  visitorsSchema,
  visitorsTodaySchema,
  websitesSchema,
} from "@/server/cc/schemas";
import { registerUser } from "../helpers/users";

/** Beispieldaten: entsprechen den Typen der Schnittstelle, und die Zahlen passen zusammen. */

let test: BoundPanelData;
let zweiter: BoundPanelData;
let testUser: { id: string };
const sum = (values: number[]) => values.reduce((x, y) => x + y, 0);

beforeAll(async () => {
  testUser = (await registerUser("test")).user;
  test = panelFor(testUser);
  zweiter = panelFor((await registerUser("zweiter")).user);
});

function fresh() {
  panelData().forgetUser(testUser.id);
}

describe("Beispieldaten entsprechen der Schnittstelle", () => {
  it("jede Antwort besteht die Prüfung, die auch für das echte Control Center gilt", async () => {
    for (const panel of [test, zweiter]) {
      const visitors = await panel.getVisitors(30);
      const reports = await panel.getReports();
      const checks: Array<[{ parse: (v: unknown) => unknown }, unknown]> = [
        [meSchema, await panel.getMe()],
        [overviewSchema, await panel.getOverview()],
        [projectsSchema, await panel.getProjects()],
        [websitesSchema, await panel.getWebsites()],
        [uptimeSchema, await panel.getUptime(30)],
        [visitorsSchema, visitors],
        [visitorsTodaySchema, await panel.getVisitorsToday()],
        [domainsSchema, await panel.getDomains()],
        [maintenanceSchema, await panel.getMaintenance()],
        [appsSchema, await panel.getApps()],
        [invoicesSchema, await panel.getInvoices()],
        [reportsSchema, reports],
        [chatSchema, await panel.getChat()],
        [chatUpdatesSchema, await panel.getChatUpdates()],
        [filesSchema, await panel.getFiles()],
      ];
      for (const site of visitors.sites) checks.push([visitorDetailSchema, await panel.getVisitorDetail(site.siteId)]);
      for (const month of reports.months) checks.push([reportSchema, await panel.getReport(month)]);
      for (const [schema, value] of checks) {
        // die Prüfung darf nichts wegwerfen müssen: Der Mock liefert genau die Felder der Schnittstelle
        expect(schema.parse(value)).toEqual(value);
      }
    }
  });

  it("Test d.o.o.: Sprache me, Website, zwei Apps (iOS + Android), eine interne App und ein Server, alle Bereiche an", async () => {
    const me = await test.getMe();
    expect(me.customer).toEqual({ number: "K-9001", name: "Test d.o.o.", language: "me" });
    expect(Object.values(me.features).every(Boolean)).toBe(true);
    expect(me.key).toEqual({ name: "Kundenpanel", expiresAt: null });
    const projects = (await test.getProjects()).items;
    expect(projects.map((p) => p.type)).toEqual(["website", "ios_app", "ios_app", "android_app", "api", "ios_app"]);
    expect(projects.every((p) => ["planning", "development", "live", "paused"].includes(p.stage))).toBe(true);
    const apps = (await test.getApps()).items;
    expect(apps.map((x) => x.platform).sort()).toEqual(["android", "android", "ios", "ios"]);
    // jede App gehört zu einem App-Projekt des Kunden
    const appProjects = new Set(projects.filter((p) => p.type.endsWith("_app")).map((p) => p.id));
    expect(apps.every((x) => x.projectId !== null && appProjects.has(x.projectId))).toBe(true);
    // ⏳ Store-Weg: jede Beispiel-App hat einen, Bewertungen höchstens 3, neueste zuerst
    expect(apps.every((x) => x.store)).toBe(true);
    for (const x of apps) {
      const dates = (x.latestReviews ?? []).map((r) => r.date);
      expect(dates.length).toBeLessThanOrEqual(3);
      expect([...dates].sort().reverse()).toEqual(dates);
    }
  });

  it("zweiter Beispielkunde: andere Daten, weniger Bereiche", async () => {
    const me = await zweiter.getMe();
    expect(me.customer.language).toBe("de");
    expect(me.features).toMatchObject({ apps: false, reports: false, offers: false, approvals: false, chat: true });
    expect((await zweiter.getProjects()).items).toHaveLength(1);
    expect((await zweiter.getApps()).items).toEqual([]);
    expect((await zweiter.getOverview()).invoices).toMatchObject({ openCount: 1, overdueCount: 1, openCents: 60_500 });
    // SSL läuft in 18 Tagen ab – das Control Center warnt erst ab 14 Tagen
    expect((await zweiter.getOverview()).nextExpiry).toMatchObject({ kind: "ssl", days: 18 });
  });
});

describe("Beispielzahlen passen zusammen", () => {
  it("Besucher: Summen stimmen mit den Tageswerten, Tage lückenlos bis heute", async () => {
    const visitors = await test.getVisitors(30);
    const site = visitors.sites[0];
    expect(site).toBeDefined();
    if (!site) return;
    expect(site.daily).toHaveLength(30);
    expect(site.totals.visits).toBe(sum(site.daily.map((d) => d.visits)));
    expect(site.totals.pageViews).toBe(sum(site.daily.map((d) => d.pageViews)));
    expect(site.daily[29]?.day).toBe(new Date().toISOString().slice(0, 10));
    for (let i = 1; i < site.daily.length; i++) {
      const gap = Date.parse(`${site.daily[i]?.day}T00:00:00Z`) - Date.parse(`${site.daily[i - 1]?.day}T00:00:00Z`);
      expect(gap).toBe(86_400_000);
    }
    // Vorzeitraum = die 30 Tage davor
    const sixty = (await test.getVisitors(60)).sites[0];
    expect(sum((sixty?.daily ?? []).slice(0, 30).map((d) => d.visits))).toBe(site.totals.visitsPrev);
    expect(site.totals.visitsPrev).toBeGreaterThan(0);
  });

  it("Überblick, Website, Besucher und Einzelheiten nennen dieselben Zahlen", async () => {
    const overview = await test.getOverview();
    const websites = await test.getWebsites();
    const week = (await test.getVisitors(7)).sites[0];
    const month = (await test.getVisitors(30)).sites[0];
    const detail = await test.getVisitorDetail(week?.siteId ?? "");
    const today = await test.getVisitorsToday();

    expect(overview.visitors).not.toBeNull();
    expect(overview.visitors?.last7Days).toBe(week?.totals.visits);
    expect(overview.visitors?.previous7Days).toBe(week?.totals.visitsPrev);
    expect(overview.visitors?.last30Days).toBe(month?.totals.visits);
    expect(overview.visitors?.today).toBe(week?.daily[6]?.visits);
    expect(websites.items[0]?.visits7d).toBe(week?.totals.visits);
    expect(detail.visits).toBe(week?.totals.visits);
    expect(detail.pageViews).toBe(week?.totals.pageViews);
    expect(today.total).toBe(sum(today.sites.map((s) => s.visits)));
    expect(today.total).toBe(overview.visitors?.today);

    // Aufteilungen ergeben wieder die Summe
    expect(sum(detail.topPages.map((x) => x.count))).toBe(detail.pageViews);
    for (const part of [detail.countries, detail.referrers, detail.devices, detail.browsers]) {
      expect(sum(part.map((x) => x.count))).toBe(detail.visits);
    }
    expect(detail.referrers.some((r) => r.name === "")).toBe(true); // "" = direkt
  });

  it("Erreichbarkeit: je Monitor genau ein kurzer Ausfall, Prozent aus den Tageswerten", async () => {
    const uptime = await test.getUptime(30);
    const monitor = uptime.monitors[0];
    expect(uptime.monitors.map((m) => [m.name, m.kind])).toEqual([
      ["test-doo.example", "website"],
      ["api.test-doo.example", "system"],
    ]);
    const siteIncidents = uptime.incidents.filter((i) => i.monitor === "test-doo.example");
    expect(siteIncidents).toHaveLength(1);
    expect(uptime.incidents.filter((i) => i.monitor === "api.test-doo.example")).toEqual([
      expect.objectContaining({ minutes: 4 }),
    ]);
    expect(siteIncidents[0]).toMatchObject({ minutes: 7, monitor: "test-doo.example" });
    const incident = siteIncidents[0];
    expect(Date.parse(incident?.endedAt ?? "") - Date.parse(incident?.startedAt ?? "")).toBe(7 * 60_000);
    expect(monitor?.daily).toHaveLength(30);
    const dayOfOutage = monitor?.daily.filter((d) => (d.uptimePercent ?? 100) < 100) ?? [];
    expect(dayOfOutage).toHaveLength(1);
    expect(dayOfOutage[0]?.day).toBe(incident?.startedAt.slice(0, 10));
    expect(dayOfOutage[0]?.uptimePercent).toBeCloseTo(((1440 - 7) / 1440) * 100, 2);
    const average = sum((monitor?.daily ?? []).map((d) => d.uptimePercent ?? 0)) / 30;
    expect(monitor?.uptimePercent).toBeCloseTo(average, 2);
    expect(monitor?.uptimePercent).toBeCloseTo(((30 * 1440 - 7) / (30 * 1440)) * 100, 2);

    const overview = await test.getOverview();
    expect(overview.uptime30dPercent).toBe(monitor?.uptimePercent);
    expect((await test.getWebsites()).items[0]?.uptime30dPercent).toBe(monitor?.uptimePercent);
    expect(overview.status).toBe("ok");
    expect(overview.websites).toEqual({ total: 1, up: 1, down: [] });
    // in einem kürzeren Zeitraum ohne den Ausfall: 100 %
    expect((await test.getUptime(7)).incidents.filter((i) => i.monitor === "test-doo.example")).toEqual([]);
    expect((await test.getUptime(7)).monitors[0]?.uptimePercent).toBe(100);
  });

  it("Geld: eine Rechnung offen, eine bezahlt – der Überblick rechnet richtig", async () => {
    const invoices = (await test.getInvoices()).items;
    expect(invoices.map((i) => i.status).sort()).toEqual(["open", "paid"]);
    const open = invoices.filter((i) => i.status !== "paid");
    expect((await test.getOverview()).invoices).toEqual({
      openCount: 1,
      openCents: sum(open.map((i) => i.totalCents - i.paidCents)),
      overdueCount: 0,
      currency: "EUR",
    });
    const paid = invoices.find((i) => i.status === "paid");
    expect(paid?.paidCents).toBe(paid?.totalCents);
  });

  it("Angebot im Stand „sent“, eine offene Freigabe, zwei Chat-Nachrichten, ein Monatsbericht", async () => {
    const overview = await test.getOverview();
    const offers = (await test.getOffers()).items;
    // ein offenes Angebot (zuerst) – dazu seit „Dodaci“ drei angenommene als Beispiele: eines, dessen Rechnung noch
    // aussteht, ein Geschenk („Poklon“, nie eine Rechnung) und eines mit bestätigter Rechnung
    expect(offers.map((o) => [o.status, o.invoiceNumber ?? null, o.gift === true])).toEqual([
      ["sent", null, false],
      ["accepted", null, false],
      ["accepted", null, true],
      ["accepted", "2026-0042", false],
    ]);
    expect(offers[0]).toMatchObject({ status: "sent", acceptedAt: null, acceptedBy: null });
    expect(overview.offers).toEqual({ openCount: 1 });

    const approvals = (await test.getApprovals()).items;
    expect(approvals).toHaveLength(1);
    expect(approvals[0]?.status).toBe("pending");
    expect(overview.approvals).toEqual({ pendingCount: 1 });

    const chat = await test.getChat();
    expect(chat.items).toHaveLength(2);
    expect(chat.items.map((m) => m.from)).toEqual(["apexstack", "customer"]); // neueste zuerst
    expect(chat.items.every((m) => /^\d+$/.test(m.id))).toBe(true);
    const updates = await test.getChatUpdates();
    expect(updates.items.map((m) => m.id)).toEqual([...chat.items].reverse().map((m) => m.id)); // älteste zuerst
    expect(updates.unread).toBe(1);
    expect(overview.chat).toEqual({ unread: 1 });

    const reports = await test.getReports();
    expect(reports.months).toHaveLength(1);
    expect(reports.months[0]).toMatch(/^\d{4}-\d{2}$/);
    expect((await test.getReportPdf(reports.months[0] ?? "", "me")).mime).toBe("application/pdf");
  });

  it("App-Zahlen: Downloads der 30 Tage = Summe der Tageswerte; Android ohne Zahlen (Testphase)", async () => {
    const apps = (await test.getApps()).items;
    const usage = await test.getAppUsage(30);
    const ios = apps.find((x) => x.platform === "ios");
    const android = apps.find((x) => x.platform === "android");
    const iosDaily = usage.apps.find((x) => x.appId === ios?.appId)?.daily ?? [];
    expect(iosDaily).toHaveLength(30);
    expect(ios?.downloads?.last30Days).toBe(sum(iosDaily.map((d) => d.downloads ?? 0)));
    // wie im Control Center: Gesamtzahl seit Veröffentlichung unbekannt (null, nicht 0)
    expect(ios?.downloads?.total).toBeNull();
    expect(ios?.activeDevices?.last30Days).toBeGreaterThanOrEqual(ios?.activeDevices?.last7Days ?? 0);
    expect(android).toMatchObject({ published: false, downloads: null, rating: null, storeUrl: null });
    expect(usage.apps.find((x) => x.appId === android?.appId)?.daily.every((d) => d.downloads === null)).toBe(true);

    const activity = await test.getActivity(30);
    const metric = activity.projects[0]?.metrics[0];
    expect(metric?.key).toBe("orders");
    expect(metric?.total).toBe(sum((metric?.daily ?? []).map((d) => d.value)));
  });
});

describe("Schreibende Beispiel-Funktionen", () => {
  it("Chat: senden, lesen, Reihenfolge", async () => {
    const user = (await registerUser("test", { name: "Chat Test" })).user;
    const panel = panelFor(user);
    const before = await panel.getChatUpdates();
    const sent = await panel.sendChatMessage("  Hvala!\r\nJavljam se.  ");
    expect(sent).toMatchObject({ from: "customer", authorName: "Chat Test", text: "Hvala!\nJavljam se.", attachments: [] });
    const updates = await panel.getChatUpdates(before.items[before.items.length - 1]?.id);
    expect(updates.items.map((m) => m.id)).toEqual([sent.id]);
    expect(BigInt(sent.id)).toBeGreaterThan(BigInt(before.items[before.items.length - 1]?.id ?? "0"));

    expect(updates.unread).toBe(before.unread);
    await panel.markChatRead(sent.id);
    expect((await panel.getChatUpdates()).unread).toBe(0);
    await panel.markChatRead("1"); // nie zurück
    expect((await panel.getChatUpdates()).unread).toBe(0);
    expect((await panel.getOverview()).chat).toEqual({ unread: 0 });

    await expect(panel.sendChatMessage("   ")).rejects.toMatchObject({ code: "invalid" });
    await expect(panel.sendChatMessage("a".repeat(4001))).rejects.toMatchObject({ code: "invalid" });
    await expect(panel.sendChatMessage("x", ["gibt-es-nicht"])).rejects.toMatchObject({ code: "invalid" });
    const page = await panel.getChat(undefined, 1);
    expect(page).toMatchObject({ hasMore: true });
    expect(page.items[0]?.id).toBe(sent.id);
    expect((await panel.getChat(sent.id, 1)).items[0]?.id).not.toBe(sent.id);
  });

  it("Dateien: hochladen mit Prüfung von Größe, Typ und Inhalt; Anhang im Chat", async () => {
    const panel = panelFor((await registerUser("test", { name: "Datei Test" })).user);
    const pdf = new TextEncoder().encode("%PDF-1.4\nBeispiel");
    const file = await panel.uploadFile({ name: "../../pfad/Brief an Leo.pdf", mime: "application/pdf", data: pdf });
    expect(file).toMatchObject({ name: "Brief an Leo.pdf", sizeBytes: pdf.byteLength, uploadedBy: "customer", uploaderName: "Datei Test", category: "material", projectId: null });
    expect((await panel.getFiles()).items[0]?.id).toBe(file.id); // neueste zuerst
    expect(Buffer.from((await panel.downloadFile(file.id)).data).toString()).toBe("%PDF-1.4\nBeispiel");

    const message = await panel.sendChatMessage("", [file.id]);
    expect(message.attachments).toEqual([{ fileId: file.id, name: "Brief an Leo.pdf", sizeBytes: pdf.byteLength, mime: "application/pdf" }]);

    await expect(panel.uploadFile({ name: "bild.png", mime: "image/png", data: pdf })).rejects.toMatchObject({ code: "unsupported_type" });
    await expect(panel.uploadFile({ name: "virus.exe", mime: "application/x-msdownload", data: pdf })).rejects.toMatchObject({ code: "unsupported_type" });
    await expect(panel.uploadFile({ name: "falsch.txt", mime: "application/pdf", data: pdf })).rejects.toMatchObject({ code: "unsupported_type" });
    await expect(panel.uploadFile({ name: "leer.pdf", mime: "application/pdf", data: new Uint8Array() })).rejects.toMatchObject({ code: "invalid" });
    const big = new Uint8Array(25 * 1024 * 1024 + 1);
    await expect(panel.uploadFile({ name: "gross.pdf", mime: "application/pdf", data: big })).rejects.toMatchObject({ code: "too_large" });
  });

  it("Angebot annehmen: einmal, danach Konflikt", async () => {
    const panel = panelFor((await registerUser("test", { name: "Angebot Test" })).user);
    const number = (await panel.getOffers()).items[0]?.number ?? "";
    // der Stand ist je Kunde – ein früherer Test könnte es schon angenommen haben
    const state = (await panel.getOffers()).items[0]?.status;
    if (state === "sent") {
      const accepted = await panel.acceptOffer(number);
      expect(accepted).toMatchObject({ status: "accepted", acceptedBy: "Angebot Test" });
      expect(accepted.acceptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }
    await expect(panel.acceptOffer(number)).rejects.toMatchObject({ code: "conflict" });
    expect((await panel.getOffers()).items[0]?.status).toBe("accepted");
    expect((await panel.getOverview()).offers).toEqual({ openCount: 0 });
    await expect(panel.acceptOffer("P-0000-0000")).rejects.toMatchObject({ code: "not_found" });
  });

  it("Freigabe: Änderungen nur mit Kommentar; danach nicht noch einmal", async () => {
    const panel = panelFor((await registerUser("test", { name: "Freigabe Test" })).user);
    const id = (await panel.getApprovals()).items[0]?.id ?? "";
    if ((await panel.getApprovals()).items[0]?.status === "pending") {
      await expect(panel.respondApproval(id, "changes")).rejects.toMatchObject({ code: "invalid", fields: { comment: "required" } });
      await expect(panel.respondApproval(id, "changes", "x".repeat(2001))).rejects.toMatchObject({ code: "invalid" });
      const answered = await panel.respondApproval(id, "changes", "  Naslov je predug.  ");
      expect(answered).toMatchObject({ status: "changes_requested", comment: "Naslov je predug.", respondedBy: "Freigabe Test" });
    }
    await expect(panel.respondApproval(id, "approve")).rejects.toMatchObject({ code: "conflict" });
    expect((await panel.getOverview()).approvals).toEqual({ pendingCount: 0 });
  });

  it("Einstellungen: Sprache und Mitteilungen", async () => {
    const panel = panelFor((await registerUser("test", { name: "Sprache Test" })).user);
    expect(await panel.updatePreferences({ language: "en" })).toEqual({ emailNotifications: true, language: "en" });
    expect((await panel.getMe()).preferences.language).toBe("en"); // Zwischenspeicher nach dem Schreiben verworfen
    expect(await panel.updatePreferences({ emailNotifications: false })).toEqual({ emailNotifications: false, language: "en" });
  });
});

describe("Schaltbare Fälle (APEX_CC_MOCK_CASE)", () => {
  it("empty: leere Listen", async () => {
    process.env.APEX_CC_MOCK_CASE = "empty";
    fresh();
    expect((await test.getProjects()).items).toEqual([]);
    expect((await test.getWebsites()).items).toEqual([]);
    expect((await test.getInvoices()).items).toEqual([]);
    expect((await test.getOffers()).items).toEqual([]);
    expect((await test.getApprovals()).items).toEqual([]);
    expect((await test.getFiles()).items).toEqual([]);
    expect((await test.getChat()).items).toEqual([]);
    expect((await test.getReports()).months).toEqual([]);
    expect((await test.getMaintenance())).toEqual({ upcoming: [], past: [] });
    const overview = await test.getOverview();
    expect(overview.websites).toEqual({ total: 0, up: 0, down: [] });
    expect(overview.uptime30dPercent).toBeNull();
    expect(overview.visitors).toBeNull();
    fresh();
  });

  it("visitors_null: keine Besucherzählung – null, nicht 0", async () => {
    process.env.APEX_CC_MOCK_CASE = "visitors_null";
    fresh();
    expect((await test.getOverview()).visitors).toBeNull();
    expect((await test.getWebsites()).items[0]?.visits7d).toBeNull();
    expect((await test.getVisitors(30)).sites).toEqual([]);
    fresh();
  });

  it("eu_excluded: Hinweis „ohne Besucher aus der EU“ überall gesetzt", async () => {
    process.env.APEX_CC_MOCK_CASE = "eu-excluded";
    fresh();
    const visitors = await test.getVisitors(30);
    expect((await test.getOverview()).visitors?.euExcluded).toBe(true);
    expect(visitors.sites[0]?.euExcluded).toBe(true);
    expect((await test.getVisitorDetail(visitors.sites[0]?.siteId ?? "")).euExcluded).toBe(true);
    expect((await test.getVisitorsToday()).sites[0]?.euExcluded).toBe(true);
    fresh();
  });

  it("site_down: Ampel rot, laufender Ausfall ohne Ende", async () => {
    process.env.APEX_CC_MOCK_CASE = "site_down";
    fresh();
    const overview = await test.getOverview();
    expect(overview.status).toBe("down");
    expect(overview.websites.down).toHaveLength(1);
    expect((await test.getWebsites()).items[0]).toMatchObject({ status: "down" });
    expect((await test.getUptime(30)).incidents[0]).toMatchObject({ endedAt: null, minutes: null });
    fresh();
  });

  it("mehrere Fälle zugleich, Schreibweise egal", async () => {
    process.env.APEX_CC_MOCK_CASE = " EU_EXCLUDED , site-down ";
    fresh();
    const overview = await test.getOverview();
    expect(overview.status).toBe("down");
    expect(overview.visitors?.euExcluded).toBe(true);
    fresh();
  });

  it("gesperrter Benutzer bekommt bei jeder Funktion 401", async () => {
    const { user } = await registerUser("test", { name: "Gesperrt Test" });
    const panel = panelFor(user);
    const ccUserId = (await panel.getMe()).user.id;
    setMockUserStatus(ccUserId, "blocked");
    panelData().forgetUser(user.id);
    for (const run of [() => panel.getMe(), () => panel.getProjects(), () => panel.getChat(), () => panel.sendChatMessage("x")]) {
      const err = await run().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CcError);
      expect(err).toMatchObject({ code: "unauthorized" });
    }
  });
});
