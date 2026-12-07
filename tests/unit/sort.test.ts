import { describe, expect, it } from "vitest";
import {
  baseAppName,
  countryName,
  projectName,
  storeSteps,
  groupApps,
  isInternalApp,
  isUpdate,
  monitorKind,
  monitorOf,
  monitorStatus,
  projectArea,
  slugOf,
  storeOf,
  storeStepIndex,
} from "@/components/panel/read/sort";
import { appsSchema, uptimeSchema } from "@/server/cc/schemas";
import type { PortalApp, PortalProject, PortalUptime, ProjectType } from "@/server/cc/types";

const project = (id: string, name: string, type: ProjectType, extra: Partial<PortalProject> = {}): PortalProject => ({
  id,
  name,
  type,
  domain: null,
  liveUrl: null,
  stage: "development",
  progressPercent: null,
  nextStep: null,
  updatedAt: "2026-11-15T10:00:00.000Z",
  ...extra,
});

const app = (appId: string, projectId: string | null, name: string, platform: "ios" | "android", extra: Partial<PortalApp> = {}): PortalApp => ({
  appId,
  projectId,
  name,
  platform,
  version: "1.0",
  published: false,
  rating: null,
  ratingCount: 0,
  storeUrl: null,
  ...extra,
});

type Monitor = PortalUptime["monitors"][number];
const monitor = (id: string, name: string, url: string, extra: Partial<Monitor> = {}): Monitor => ({
  id,
  name,
  url,
  uptimePercent: 99.9,
  avgLatencyMs: 100,
  daily: [],
  ...extra,
});

describe("Bereiche nach Projektart", () => {
  it("Websites, Apps und Technik im Hintergrund", () => {
    expect(projectArea("website")).toBe("sites");
    expect(projectArea("web_app")).toBe("sites");
    expect(projectArea("ios_app")).toBe("apps");
    expect(projectArea("android_app")).toBe("apps");
    for (const type of ["api", "database", "software", "other"] as const) expect(projectArea(type)).toBe("system");
  });
});

describe("App-Namen ohne Plattform", () => {
  it("entfernt Zusätze wie (iOS), (Android), – iOS, iPhone", () => {
    expect(baseAppName("Go4Y App (iOS)")).toBe("Go4Y App");
    expect(baseAppName("Go4Y App (Android)")).toBe("Go4Y App");
    expect(baseAppName("Go4Y Driver (ios)")).toBe("Go4Y Driver");
    expect(baseAppName("FishHouse Take&Go (iOS)")).toBe("FishHouse Take&Go");
    expect(baseAppName("Shop – Android")).toBe("Shop");
    expect(baseAppName("Shop iPhone")).toBe("Shop");
    expect(baseAppName("Masterlift-App")).toBe("Masterlift-App");
    expect(baseAppName("iOS")).toBe("iOS"); // nie leer
  });

  it("Anker ohne Sonderzeichen", () => {
    expect(slugOf("Aplikacija za vozače")).toBe("aplikacija-za-vozace");
    expect(slugOf("FishHouse Take&Go")).toBe("fishhouse-take-go");
    expect(slugOf("Đurđevak")).toBe("djurdjevak");
    expect(slugOf("!!!")).toBe("aplikacija");
  });
});

describe("App-Gruppen", () => {
  it("iPhone und Android derselben App gehören zusammen (echte Namen aus dem Control Center)", () => {
    const projects = [
      project("w", "Go4Y", "website"),
      project("api", "Go4Y API (Supabase)", "api"),
      project("a1", "Go4Y App (iOS)", "ios_app"),
      project("a2", "Go4Y App (Android)", "android_app"),
      project("d1", "Go4Y Driver (iOS)", "ios_app"),
      project("d2", "Go4Y Driver (Android)", "android_app"),
      project("ad", "Go4Y Admin (iOS)", "ios_app"),
    ];
    const groups = groupApps(projects, []);
    expect(groups.map((g) => [g.name, g.projects.map((p) => p.id)])).toEqual([
      ["Go4Y App", ["a1", "a2"]],
      ["Go4Y Driver", ["d1", "d2"]],
      ["Go4Y Admin", ["ad"]],
    ]);
    expect(groups.map((g) => g.slug)).toEqual(["go4y-app", "go4y-driver", "go4y-admin"]);
  });

  it("group aus dem Control Center hat Vorrang, iOS steht vor Android, gleicher nächster Schritt nur einmal", () => {
    const step = { text: "Objava uskoro.", waitingFor: "apexstack" as const, dueDate: null };
    const projects = [
      project("p1", "Vozači iPhone-Version", "ios_app", { nextStep: step }),
      project("p2", "Vozači za Android", "android_app", { nextStep: { ...step, text: " Objava uskoro. " } }),
    ];
    const apps = [
      app("x2", "p2", "Vozači", "android", { group: "Aplikacija za vozače" }),
      app("x1", "p1", "Vozači", "ios", { group: "Aplikacija za vozače" }),
    ];
    const [group, ...rest] = groupApps(projects, apps);
    expect(rest).toEqual([]);
    expect(group?.name).toBe("Aplikacija za vozače");
    expect(group?.apps.map((a) => a.platform)).toEqual(["ios", "android"]);
    expect(group?.nextSteps).toHaveLength(1);
  });

  it("App an einer Website bleibt bei der Website; App ohne Projekt bekommt eine eigene Gruppe", () => {
    const projects = [project("w", "Web-sajt", "website")];
    const groups = groupApps(projects, [app("x", "w", "Web", "ios"), app("y", null, "Katalog (Android)", "android")]);
    expect(groups.map((g) => g.name)).toEqual(["Katalog"]);
  });

  it("Groß-/Kleinschreibung und Satzzeichen egal (wie im Control Center): eine Gruppe", () => {
    const groups = groupApps([project("a", "Masterlift-App", "ios_app"), project("b", "MasterLift App (Android)", "android_app")], []);
    expect(groups.map((g) => g.projects.map((p) => p.id))).toEqual([["a", "b"]]);
  });

  it("„Name im Panel“ (customerName) bestimmt Gruppe und Anzeige", () => {
    const groups = groupApps(
      [
        project("a", "Go4Y App (iOS)", "ios_app", { customerName: "Go4Y za putnike" }),
        project("b", "Go4Y – Taxi in Montenegro", "android_app", { customerName: "Go4Y za putnike" }),
        project("c", "Go4Y Driver (iOS)", "ios_app", { customerName: null }),
      ],
      [],
    );
    expect(groups.map((g) => [g.name, g.projects.map((p) => p.id)])).toEqual([
      ["Go4Y za putnike", ["a", "b"]],
      ["Go4Y Driver", ["c"]],
    ]);
    expect(projectName({ name: "X (iOS)", customerName: "  " })).toBe("X (iOS)");
    expect(projectName({ name: "X (iOS)", customerName: "Moja aplikacija" })).toBe("Moja aplikacija");
  });

  it("gleicher Anker zweimal wird durchnummeriert", () => {
    const groups = groupApps([project("a", "Šop", "ios_app"), project("b", "Sop", "android_app")], []);
    expect(groups.map((g) => g.slug)).toEqual(["sop", "sop-2"]);
  });
});

describe("Store-Weg", () => {
  it("ohne Angaben aus published abgeleitet", () => {
    expect(storeOf(app("a", null, "A", "ios", { published: true, version: "2.1" }))).toMatchObject({ state: "live", version: "2.1", liveVersion: "2.1" });
    expect(storeOf(app("a", null, "A", "ios", { published: false }))).toMatchObject({ state: "testing", liveVersion: null });
  });

  it("Google Play: keine Prüfung – vier Schritte, in_review/rejected stehen auf dem Test", () => {
    expect(storeSteps("android")).toEqual(["development", "testing", "approved", "live"]);
    expect(storeStepIndex("testing", "android")).toBe(1);
    expect(storeStepIndex("in_review", "android")).toBe(1);
    expect(storeStepIndex("rejected", "android")).toBe(1);
    expect(storeStepIndex("approved", "android")).toBe(2);
    expect(storeStepIndex("live", "android")).toBe(3);
  });

  it("Schritte: Änderungen gewünscht steht auf „Provjera“, entfernt auf „U prodavnici“", () => {
    expect(storeStepIndex("development")).toBe(0);
    expect(storeStepIndex("in_review")).toBe(2);
    expect(storeStepIndex("rejected")).toBe(2);
    expect(storeStepIndex("approved")).toBe(3);
    expect(storeStepIndex("live")).toBe(4);
    expect(storeStepIndex("removed")).toBe(4);
  });

  it("Update erkannt, wenn eine neuere Version geprüft wird", () => {
    const base = { since: null, releaseAt: null, liveSince: null };
    expect(isUpdate({ ...base, state: "in_review", version: "1.0.2", liveVersion: "1.0.1" })).toBe(true);
    expect(isUpdate({ ...base, state: "in_review", version: "1.0", liveVersion: null })).toBe(false);
    expect(isUpdate({ ...base, state: "live", version: "1.0.1", liveVersion: "1.0.1" })).toBe(false);
  });
});

describe("Länder der Bewertungen", () => {
  it("dreistellige Codes werden zu Landesnamen der Sprache, unbekannte fallen weg", () => {
    expect(countryName("MNE", "sr-Latn-ME")).toBe("Crna Gora");
    expect(countryName("DEU", "de-DE")).toBe("Deutschland");
    expect(countryName("deu", "en-GB")).toBe("Germany");
    expect(countryName("RS", "en-GB")).toBe("Serbia");
    expect(countryName("ZZZ", "en-GB")).toBeNull();
    expect(countryName(null, "en-GB")).toBeNull();
  });
});

describe("Monitore zuordnen", () => {
  const projects = [
    project("w", "Go4Y", "website", { domain: "Go4y.me" }),
    project("api", "Go4Y API (Supabase)", "api", { domain: "api.go4y.net" }),
  ];
  const sites = [
    { projectId: "w", name: "Go4Y", domain: "go4y.me", url: "https://go4y.me", status: "up" as const, downSince: null, uptime30dPercent: 100, avgLatencyMs: 1, visits7d: null, speed: null },
  ];

  it("kind des Control Centers gilt zuerst", () => {
    expect(monitorKind(monitor("1", "x", "https://go4y.me", { kind: "system" }), projects, sites)).toBe("system");
  });

  it("sonst über das Projekt, dann über die Domain einer Website, sonst Technik", () => {
    expect(monitorKind(monitor("1", "x", "https://whatever.example", { projectId: "w" }), projects, sites)).toBe("website");
    expect(monitorKind(monitor("2", "go4y.me", "https://www.go4y.me/"), projects, sites)).toBe("website");
    expect(monitorKind(monitor("3", "api", "https://api.go4y.net/rest/v1/"), projects, sites)).toBe("system");
    expect(monitorKind(monitor("4", "?", "https://unbekannt.example"), projects, sites)).toBe("system");
  });

  it("Monitor eines Projekts über projectId oder Domain, Stand über laufende Ausfälle", () => {
    const m1 = monitor("1", "api.go4y.net", "https://api.go4y.net/health");
    const m2 = monitor("2", "go4y.me", "https://go4y.me", { projectId: "w" });
    expect(monitorOf(projects[1]!, [m2, m1])).toBe(m1);
    expect(monitorOf(projects[0]!, [m1, m2])).toBe(m2);
    expect(monitorStatus(m1, [{ monitor: "api.go4y.net", startedAt: "2026-11-15T10:00:00.000Z", endedAt: null, minutes: null }])).toBe("down");
    expect(monitorStatus(m1, [])).toBe("up");
    expect(monitorStatus({ ...m1, uptimePercent: null }, [])).toBe("unknown");
  });
});

describe("Schemas: neue Felder sind freiwillig und fehlertolerant", () => {
  const base = { appId: "a", projectId: null, name: "A", platform: "ios", version: null, published: false, rating: null, ratingCount: 0, storeUrl: null };

  it("ohne neue Felder (heutiges Control Center) gültig", () => {
    const parsed = appsSchema.parse({ items: [base] });
    expect(parsed.items[0]?.store).toBeUndefined();
  });

  it("mit Store-Weg, Gruppe und Bewertungen gültig", () => {
    const parsed = appsSchema.parse({
      items: [
        {
          ...base,
          group: "Vozači",
          store: { state: "approved", since: null, version: "1.0", releaseAt: "2026-11-18T08:00:00.000Z", liveVersion: null, liveSince: null },
          latestReviews: [{ rating: 5, title: null, text: "Top", date: "2026-11-14T10:00:00.000Z", version: "1.0", country: "ME", author: "fällt weg" }],
        },
      ],
    });
    expect(parsed.items[0]?.store?.state).toBe("approved");
    expect(parsed.items[0]?.latestReviews?.[0]).not.toHaveProperty("author");
  });

  it("unbekannter Zustand bricht die Liste nicht – der Store-Weg fällt dann weg", () => {
    const parsed = appsSchema.parse({ items: [{ ...base, store: { state: "WAITING_FOR_REVIEW" } }] });
    expect(parsed.items[0]?.store).toBeNull();
  });

  it("Monitore mit und ohne Projekt/Art", () => {
    const m = { id: "1", name: "x", url: "https://x", uptimePercent: null, avgLatencyMs: null, daily: [] };
    expect(uptimeSchema.parse({ days: 30, monitors: [m], incidents: [] }).monitors[0]?.kind).toBeUndefined();
    expect(uptimeSchema.parse({ days: 30, monitors: [{ ...m, projectId: "p", kind: "system" }], incidents: [] }).monitors[0]?.kind).toBe("system");
    expect(uptimeSchema.parse({ days: 30, monitors: [{ ...m, kind: "server" }], incidents: [] }).monitors[0]?.kind).toBeNull();
  });
});


describe("interne Apps (nur für den Kunden, nie im Store)", () => {
  it("„Go4Y Admin (iOS)“ ist intern, „Go4Y App“/„Go4Y Driver“ nicht", () => {
    const projects = [
      project("a1", "Go4Y App (iOS)", "ios_app"),
      project("a2", "Go4Y App (Android)", "android_app"),
      project("d1", "Go4Y Driver (iOS)", "ios_app"),
      project("x1", "Go4Y Admin (iOS)", "ios_app"),
    ];
    const groups = groupApps(projects, [app("x", "x1", "Go4Y Admin", "ios")]);
    expect(groups.map((g) => [g.name, g.internal])).toEqual([
      ["Go4Y App", false],
      ["Go4Y Driver", false],
      ["Go4Y Admin", true],
    ]);
  });

  it("ausdrücklich gesetzt schlägt den Namen", () => {
    expect(isInternalApp("Admin", [project("p", "Admin", "ios_app", { internal: false })], [])).toBe(false);
    expect(isInternalApp("Kasa", [project("p", "Kasa", "ios_app", { internal: true })], [])).toBe(true);
    expect(isInternalApp("Kasa", [], [app("a", null, "Kasa", "android", { distribution: "internal" })])).toBe(true);
    expect(isInternalApp("Admin", [], [app("a", null, "Admin", "ios", { distribution: "store" })])).toBe(false);
  });

  it("Wortgrenzen: „Administracija“ oder „Badminton“ zählen nicht", () => {
    expect(isInternalApp("Badminton klub", [], [])).toBe(false);
    expect(isInternalApp("Administracija", [], [])).toBe(false);
    expect(isInternalApp("Interna kasa", [], [])).toBe(true);
    expect(isInternalApp("Master-Admin", [], [])).toBe(true);
  });
});
