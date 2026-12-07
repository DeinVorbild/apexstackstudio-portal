import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { withCache } from "@/server/cc/cache";
import { CcError, panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { listMockIssues, mockIssueReopenComments, setMockIssueStatus } from "@/server/cc/mock/adapter";
import type { Ctx, PanelData } from "@/server/cc/panel-data";
import { PortalV1Adapter } from "@/server/cc/portal-v1";
import { issueSchema, issuesSchema, meSchema, overviewSchema } from "@/server/cc/schemas";
import type { IssueInput, PortalIssue } from "@/server/cc/types";
import { Secret } from "@/server/crypto";
import { waitingItems } from "@/components/panel/read/logic";
import { startFakeCc, type FakeCc } from "../helpers/fake-cc";
import { registerUser } from "../helpers/users";

/**
 * Fehlermeldungen „Prijava greške“ in der Datenschicht: Verträglichkeit der Schemas mit dem
 * heutigen Control Center, Beispieldaten, Regeln der Eingabe, Übergänge (wieder öffnen nur aus
 * „resolved“ oder „rejected“), Rechtetrennung, Zwischenspeicher und die Aufrufe des Adapters
 * „portalV1“. Zu einer Fehlermeldung gibt es nie ein Angebot und nie eine Rechnung.
 */

const A_WEB = "a0000000-0000-4000-8000-000000000001";
const A_APP = "a0000000-0000-4000-8000-000000000002";
const B_WEB = "a0000000-0000-4000-8000-000000000021";
const A_FILE = "f0000000-0000-4000-8000-000000000002";
const B_FILE = "f0000000-0000-4000-8000-000000000021";

let a: BoundPanelData;
let b: BoundPanelData;
let c: BoundPanelData;

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "ok";
  } catch (err) {
    return err instanceof CcError ? err.code : `anderer Fehler: ${String(err)}`;
  }
}

const input = (extra: Partial<IssueInput> = {}): IssueInput => ({
  projectId: A_WEB,
  title: "Dugme ne radi",
  description: "Klik na dugme ne radi ništa. Trebalo bi da otvori formu.",
  severity: "annoying",
  ...extra,
});

const find = async (panel: BoundPanelData, id: string) => (await panel.getIssues()).items.find((i) => i.id === id);

beforeAll(async () => {
  a = panelFor((await registerUser("test", { name: "Ana Test" })).user);
  b = panelFor((await registerUser("zweiter", { name: "Marko Zweiter" })).user);
  c = panelFor((await registerUser("dritter", { name: "Jelena Treća" })).user);
});

// ---- Verträglichkeit ---------------------------------------------------------------------------

describe("Schemas: Antworten des heutigen Control Centers bleiben gültig", () => {
  const OLD_ME = {
    customer: { number: "K-0007", name: "Beispiel d.o.o.", language: "me" },
    user: { id: "u1", name: "Ana", email: "ana@example.com" },
    projects: [{ id: "p1", name: "Sajt", type: "website", domain: "example.com" }],
    features: { websites: true, visitors: true, uptime: true, domains: true, apps: false, invoices: true, reports: true, chat: true, files: true, offers: false, approvals: false, activity: false },
    preferences: { emailNotifications: true, language: "me" },
    key: { name: "Kundenpanel", expiresAt: null },
  };
  const OLD_OVERVIEW = {
    asOf: "2026-11-23T10:00:00.000Z",
    status: "ok",
    websites: { total: 1, up: 1, down: [] },
    uptime30dPercent: 99.98,
    visitors: null,
    invoices: null,
    nextExpiry: null,
    nextMaintenance: null,
    chat: { unread: 0 },
  };

  it("/me ohne features.issues: gültig, der Bereich gilt als aus", () => {
    expect(meSchema.parse(OLD_ME).features.issues).toBe(false);
    expect(meSchema.parse({ ...OLD_ME, features: { ...OLD_ME.features, issues: true } }).features.issues).toBe(true);
    expect(meSchema.parse({ ...OLD_ME, features: { ...OLD_ME.features, issues: 1 } }).features.issues).toBe(false);
  });

  it("/overview ohne issues: gültig; mit issues und mit null ebenfalls", () => {
    expect(overviewSchema.parse(OLD_OVERVIEW).issues ?? null).toBeNull();
    expect(overviewSchema.parse({ ...OLD_OVERVIEW, issues: null }).issues).toBeNull();
    expect(overviewSchema.parse({ ...OLD_OVERVIEW, issues: { openCount: 3 } }).issues).toEqual({ openCount: 3 });
  });

  it("Meldung: Pflichtfelder streng, freiwillige Felder dürfen fehlen, unbekannte fallen weg", () => {
    const minimal = { id: "G-1", projectId: "p1", project: "Sajt", title: "Dugme ne radi", description: "Klik ne radi ništa.", severity: "minor", status: "reported", createdAt: "2026-11-23T10:00:00.000Z", createdBy: "Ana", updatedAt: "2026-11-23T10:00:00.000Z" };
    expect(issueSchema.parse({ ...minimal, internalNote: "geheim", assignee: "Leo" })).toEqual({ ...minimal, where: null, files: [], resolvedAt: null, reply: null, messages: [], canMessage: false });
    expect(issueSchema.safeParse({ ...minimal, id: "a/b" }).success).toBe(false);
    expect(issueSchema.safeParse({ ...minimal, id: "x".repeat(65) }).success).toBe(false);
    expect(issueSchema.safeParse({ ...minimal, status: "open" }).success).toBe(false);
    expect(issueSchema.safeParse({ ...minimal, severity: "critical" }).success).toBe(false);
    const { updatedAt: _updatedAt, ...withoutUpdate } = minimal;
    expect(issueSchema.safeParse(withoutUpdate).success).toBe(false);
  });

  it("Startseite „Čeka na tebe“: eine Fehlermeldung wartet auf ApexStack, nicht auf den Kunden – sie steht dort nicht", () => {
    const features = { websites: true, visitors: true, uptime: true, domains: true, apps: true, invoices: true, reports: true, chat: true, files: true, offers: true, approvals: true, activity: true, requests: true, issues: true };
    const overview = overviewSchema.parse({ ...OLD_OVERVIEW, chat: { unread: 2 }, issues: { openCount: 4 } });
    expect(waitingItems(overview, features)).toEqual([{ kind: "messages", count: 2, href: "/poruke" }]);
    expect(waitingItems(overviewSchema.parse({ ...OLD_OVERVIEW, issues: { openCount: 4 } }), features)).toEqual([]);
  });
});

// ---- Beispieldaten -------------------------------------------------------------------------------

describe("Beispieldaten: Meldungen in jedem Stand", () => {
  it("Kunde A: gemeldet, in Arbeit, behoben, kein Fehler – offene zuerst, dann neueste zuerst", async () => {
    const issues = (await a.getIssues()).items;
    expect(issues.map((i) => [i.id, i.status])).toEqual([
      ["G-1004", "reported"],
      ["G-1003", "in_progress"],
      ["G-1002", "resolved"],
      ["G-1001", "rejected"],
    ]);
    const [reported, working, resolved, rejected] = issues;
    expect(reported).toMatchObject({ project: "Web-sajt", severity: "blocking", createdBy: "Ana Test", reply: null, resolvedAt: null, where: "https://test-doo.example/kontakt" });
    expect(reported?.updatedAt).toBe(reported?.createdAt);
    expect(working).toMatchObject({ project: "Mobilna aplikacija", severity: "annoying", resolvedAt: null });
    expect(working?.reply).toMatch(/\S/);
    expect((working?.updatedAt ?? "") > (working?.createdAt ?? "")).toBe(true);
    expect(resolved?.resolvedAt).toBe(resolved?.updatedAt);
    expect(resolved?.reply).toMatch(/\S/);
    // „kein Fehler“ ist nicht „behoben“ – und trägt immer eine Antwort
    expect(rejected).toMatchObject({ resolvedAt: null, where: null });
    expect(rejected?.reply).toMatch(/\S/);

    const projects = new Set((await a.getProjects()).items.map((p) => p.id));
    for (const i of issues) {
      expect(projects.has(i.projectId)).toBe(true);
      expect(i.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      expect(i.title.length).toBeGreaterThanOrEqual(3);
      expect(i.title.length).toBeLessThanOrEqual(120);
      expect(i.description.length).toBeGreaterThanOrEqual(10);
      expect(i.description.length).toBeLessThanOrEqual(4000);
      expect(i.updatedAt >= i.createdAt).toBe(true);
    }
    // nie ein Angebot, nie eine Rechnung
    expect(JSON.stringify(issues)).not.toMatch(/offerNumber|invoiceNumber|totalCents/);
  });

  it("die Antworten bestehen die Prüfung, die auch für das echte Control Center gilt", async () => {
    for (const panel of [a, b, c]) {
      const checks: Array<[{ parse: (v: unknown) => unknown }, unknown]> = [
        [meSchema, await panel.getMe()],
        [overviewSchema, await panel.getOverview()],
        [issuesSchema, await panel.getIssues()],
      ];
      for (const [schema, value] of checks) expect(schema.parse(value)).toEqual(value);
    }
  });

  it("features und Überblick: A und B haben den Bereich, C nicht; gezählt werden gemeldet + in Arbeit", async () => {
    expect((await a.getMe()).features.issues).toBe(true);
    expect((await b.getMe()).features.issues).toBe(true);
    expect((await c.getMe()).features.issues).toBe(false);
    expect((await a.getOverview()).issues).toEqual({ openCount: 2 });
    expect((await b.getOverview()).issues).toEqual({ openCount: 1 });
    expect((await c.getOverview()).issues).toBeNull();
    expect((await c.getIssues()).items).toEqual([]);
  });

  it("Kunde B hat eine eigene Meldung; keiner sieht die des anderen", async () => {
    const mine = (await b.getIssues()).items;
    expect(mine.map((i) => [i.id, i.status, i.project, i.createdBy])).toEqual([["G-2001", "reported", "Website", "Marko Zweiter"]]);
    const dataA = JSON.stringify(await a.getIssues());
    const dataB = JSON.stringify(mine);
    for (const mark of ["G-2001", "Marko Zweiter", "zweiter-test.example", B_WEB]) expect(dataA).not.toContain(mark);
    for (const mark of ["G-1001", "G-1004", "Ana Test", "Web-sajt", "test-doo.example", A_WEB]) expect(dataB).not.toContain(mark);
  });

  it("empty: keine Meldungen", async () => {
    process.env.APEX_CC_MOCK_CASE = "empty";
    panelData().clear();
    expect((await a.getIssues()).items).toEqual([]);
    expect(await code(() => a.createIssue(input()))).toBe("not_found");
    delete process.env.APEX_CC_MOCK_CASE;
    panelData().clear();
  });
});

// ---- Regeln der Eingabe ------------------------------------------------------------------------

describe("Fehler melden: Regeln", () => {
  it("legt eine Meldung im Stand „reported“ an – mit Ort, Dringlichkeit, Dateien und dem Namen des Benutzers", async () => {
    const before = (await a.getIssues()).items.length;
    const created = await a.createIssue(
      input({ title: "  Dugme   „Pošalji“ ne radi ", description: "  Klik ne radi ništa.\r\nTrebalo bi da otvori formu.  ", where: "  https://test-doo.example/kontakt  ", severity: "blocking", fileIds: [A_FILE, A_FILE] }),
    );
    expect(created).toMatchObject({
      projectId: A_WEB,
      project: "Web-sajt",
      title: "Dugme „Pošalji“ ne radi",
      description: "Klik ne radi ništa.\nTrebalo bi da otvori formu.",
      where: "https://test-doo.example/kontakt",
      severity: "blocking",
      files: [{ fileId: A_FILE, name: "logo.svg" }],
      status: "reported",
      createdBy: "Ana Test",
      resolvedAt: null,
      reply: null,
    });
    expect(created.updatedAt).toBe(created.createdAt);
    expect(Date.parse(created.createdAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(issueSchema.parse(created)).toEqual(created);

    // sofort in der Liste, an erster Stelle (offen und am neuesten)
    const list = (await a.getIssues()).items;
    expect(list).toHaveLength(before + 1);
    expect(list[0]).toEqual(created);
    expect((await a.getOverview()).issues?.openCount).toBe(3);
    // ohne Ort: null, nicht ""
    expect((await a.createIssue(input({ where: "   " }))).where).toBeNull();
    expect((await a.createIssue(input())).where).toBeNull();
  });

  it("Titel 3–120, Beschreibung 10–4000, Ort bis 300, Dringlichkeit aus der Liste, höchstens 10 Dateien", async () => {
    const before = (await a.getIssues()).items.length;
    const bad: Array<[Partial<IssueInput>, Record<string, string>]> = [
      [{ title: "ab" }, { title: "too_short" }],
      [{ title: "   " }, { title: "too_short" }],
      [{ title: "x".repeat(121) }, { title: "too_long" }],
      [{ description: "zu kurz" }, { description: "too_short" }],
      [{ description: "x".repeat(4001) }, { description: "too_long" }],
      [{ where: "x".repeat(301) }, { where: "too_long" }],
      [{ severity: "critical" as never }, { severity: "unknown" }],
      [{ severity: undefined as never }, { severity: "unknown" }],
      [{ fileIds: Array.from({ length: 11 }, (_, i) => `datei-${i}`) }, { fileIds: "too_many" }],
    ];
    for (const [extra, fields] of bad) {
      const err = await a.createIssue(input(extra)).catch((e: unknown) => e);
      expect(err, JSON.stringify(fields)).toMatchObject({ code: "invalid", fields });
    }
    // die Grenzen selbst gehen
    const edge = await a.createIssue(input({ title: "abc", description: "x".repeat(4000), where: "y".repeat(300), severity: "minor" }));
    expect(edge).toMatchObject({ title: "abc", severity: "minor" });
    expect((await a.createIssue(input({ title: "x".repeat(120), description: "0123456789" }))).title).toHaveLength(120);
    expect((await a.getIssues()).items).toHaveLength(before + 2);
  });

  it("fremdes oder unbekanntes Projekt und fremde Datei: gibt es nicht (404) – nichts wird angelegt", async () => {
    const beforeA = (await a.getIssues()).items.length;
    const beforeB = (await b.getIssues()).items.length;
    expect(await code(() => a.createIssue(input({ projectId: B_WEB })))).toBe("not_found");
    expect(await code(() => b.createIssue(input({ projectId: A_WEB })))).toBe("not_found");
    expect(await code(() => a.createIssue(input({ projectId: "a0000000-0000-4000-8000-000000000099" })))).toBe("not_found");
    expect(await code(() => a.createIssue(input({ fileIds: [B_FILE] })))).toBe("not_found");
    expect(await code(() => b.createIssue(input({ projectId: B_WEB, fileIds: [A_FILE] })))).toBe("not_found");
    expect((await a.getIssues()).items).toHaveLength(beforeA);
    expect((await b.getIssues()).items).toHaveLength(beforeB);
  });

  it("derselbe Idempotency-Key: dieselbe Meldung, keine zweite; für einen anderen Aufruf: 409", async () => {
    const before = (await a.getIssues()).items.length;
    const key = "doppelklick-greska-1";
    const first = await a.createIssue(input({ title: "Nur einmal" }), key);
    expect(await a.createIssue(input({ title: "Nur einmal" }), key)).toEqual(first);
    const [x, y] = await Promise.all([a.createIssue(input(), "doppelklick-greska-2"), a.createIssue(input(), "doppelklick-greska-2")]);
    expect(x?.id).toBe(y?.id);
    expect((await a.getIssues()).items).toHaveLength(before + 2);
    // derselbe Schlüssel für eine Anfrage aus „Dodaci“ ist ein anderer Aufruf
    expect(await code(() => a.createRequest({ projectId: A_WEB, items: [{ code: "other", title: "Nešto drugo" }] }, key))).toBe("conflict");
  });
});

// ---- Übergänge ---------------------------------------------------------------------------------

describe("Stand einer Meldung: Leo setzt ihn, der Kunde kann wieder öffnen", () => {
  let issue: PortalIssue;

  it("gemeldet → in Arbeit → behoben: Stand, Antwort und Zeitpunkte – ohne Wartezeit sichtbar", async () => {
    issue = await a.createIssue(input({ projectId: A_APP, title: "Korpa se ne otvara", severity: "blocking" }));
    const openBefore = (await a.getOverview()).issues?.openCount ?? 0;

    setMockIssueStatus(issue.id, "in_progress", "  Gledamo.  ");
    const working = await find(a, issue.id);
    expect(working).toMatchObject({ status: "in_progress", reply: "Gledamo.", resolvedAt: null });
    expect((working?.updatedAt ?? "") >= issue.createdAt).toBe(true);
    expect((await a.getOverview()).issues).toEqual({ openCount: openBefore });

    setMockIssueStatus(issue.id, "resolved", "Popravljeno u verziji 1.0.3.");
    const resolved = await find(a, issue.id);
    expect(resolved).toMatchObject({ status: "resolved", reply: "Popravljeno u verziji 1.0.3." });
    expect(resolved?.resolvedAt).toBe(resolved?.updatedAt);
    expect((await a.getOverview()).issues).toEqual({ openCount: openBefore - 1 });
    // behobene stehen hinter den offenen
    const order = (await a.getIssues()).items.map((i) => i.status);
    expect(order.lastIndexOf("reported")).toBeLessThan(order.indexOf("resolved"));
    expect(order.lastIndexOf("in_progress")).toBeLessThan(order.indexOf("resolved"));
  });

  it("„Još ne radi“ nur aus „behoben“ oder „kein Fehler“ – sonst 409; der Kommentar ist Pflicht (5–1000 Zeichen)", async () => {
    // Kommentar fehlt, zu kurz, zu lang
    for (const [comment, reason] of [["", "too_short"], ["   ", "too_short"], ["ne", "too_short"], ["x".repeat(1001), "too_long"]] as const) {
      const err = await a.reopenIssue(issue.id, comment).catch((e: unknown) => e);
      expect(err, reason).toMatchObject({ code: "invalid", fields: { comment: reason } });
    }
    expect((await find(a, issue.id))?.status).toBe("resolved");

    const openBefore = (await a.getOverview()).issues?.openCount ?? 0;
    const reopened = await a.reopenIssue(issue.id, "  I dalje se ne otvara.\r\nProbala sam dva puta.  ");
    expect(reopened).toMatchObject({ id: issue.id, status: "reported", resolvedAt: null, reply: null, title: "Korpa se ne otvara" });
    expect(reopened.updatedAt >= issue.createdAt).toBe(true);
    expect(issueSchema.parse(reopened)).toEqual(reopened);
    expect(await find(a, issue.id)).toEqual(reopened);
    expect((await a.getOverview()).issues).toEqual({ openCount: openBefore + 1 });
    // der Kommentar ist bei ApexStack angekommen
    expect(mockIssueReopenComments(issue.id)).toEqual([expect.objectContaining({ by: "Ana Test", comment: "I dalje se ne otvara.\nProbala sam dva puta." })]);

    // jetzt wieder „gemeldet“: ein zweites Mal geht nicht – auch nicht in Arbeit
    expect(await code(() => a.reopenIssue(issue.id, "noch einmal bitte"))).toBe("conflict");
    setMockIssueStatus(issue.id, "in_progress");
    expect(await code(() => a.reopenIssue(issue.id, "noch einmal bitte"))).toBe("conflict");
    expect((await find(a, issue.id))?.reply).toBeNull();

    // „kein Fehler“ → wieder öffnen geht; die Kommentare sammeln sich bei ApexStack
    setMockIssueStatus(issue.id, "rejected", "Ne možemo da ponovimo grešku.");
    expect(await find(a, issue.id)).toMatchObject({ status: "rejected", resolvedAt: null, reply: "Ne možemo da ponovimo grešku." });
    expect((await a.reopenIssue(issue.id, "Dešava se na Android telefonu.")).status).toBe("reported");
    expect(mockIssueReopenComments(issue.id).map((x) => x.comment)).toEqual(["I dalje se ne otvara.\nProbala sam dva puta.", "Dešava se na Android telefonu."]);
  });

  it("Beispiele: behoben und „kein Fehler“ lassen sich wieder öffnen, gemeldet und in Arbeit nicht", async () => {
    expect(await code(() => a.reopenIssue("G-1004", "i dalje ne radi"))).toBe("conflict");
    expect(await code(() => a.reopenIssue("G-1003", "i dalje ne radi"))).toBe("conflict");
    expect((await a.reopenIssue("G-1002", "Galerija je i dalje spora.")).status).toBe("reported");
    expect((await a.reopenIssue("G-1001", "Radno vrijeme je i dalje pogrešno.")).status).toBe("reported");
    expect((await a.getIssues()).items.filter((i) => ["G-1002", "G-1001"].includes(i.id)).every((i) => i.status === "reported" && i.reply === null)).toBe(true);
  });

  it("fremde, unbekannte und verformte Kennungen: 404 – die Meldung des anderen bleibt, wie sie ist", async () => {
    setMockIssueStatus("G-2001", "resolved", "Behoben.");
    expect(await code(() => a.reopenIssue("G-2001", "geht noch nicht"))).toBe("not_found");
    expect(await code(() => a.reopenIssue("G-0000", "geht noch nicht"))).toBe("not_found");
    for (const bad of ["", "../G-1004", "G 1004", "x".repeat(65), "G-1004?x=1"]) expect(await code(() => a.reopenIssue(bad, "geht noch nicht")), bad).toBe("not_found");
    expect(await find(b, "G-2001")).toMatchObject({ status: "resolved", reply: "Behoben." });
    // die eigene geht
    expect((await b.reopenIssue("G-2001", "Geht am Handy noch nicht.")).status).toBe("reported");
    expect(mockIssueReopenComments("G-2001").map((x) => x.by)).toEqual(["Marko Zweiter"]);
  });

  it("Werkzeug für Skripte: Liste aller Meldungen, Fehler bei unbekannter Kennung und unbekanntem Stand", () => {
    const all = listMockIssues();
    expect(all.some((e) => e.customerKey === "test" && e.issue.id === "G-1004")).toBe(true);
    expect(all.some((e) => e.customerKey === "zweiter" && e.issue.id === "G-2001")).toBe(true);
    expect(all.every((e) => e.customerKey !== "dritter")).toBe(true);
    expect(() => setMockIssueStatus("G-0000", "resolved")).toThrow(/gibt es nicht/);
    expect(() => setMockIssueStatus("G-1004", "reported" as never)).toThrow(/Stand/);
  });
});

// ---- Zwischenspeicher --------------------------------------------------------------------------

describe("Zwischenspeicher", () => {
  const ctx: Ctx = { key: new Secret("cpk_a_schluessel_1234"), userId: "konto-a" };

  it("Meldungen werden kurz gehalten; nach Melden und Wieder-Öffnen sind Liste und Überblick frisch", async () => {
    const calls: string[] = [];
    const data = withCache({
      async getIssues() {
        calls.push("getIssues");
        return { items: [] };
      },
      async getOverview() {
        calls.push("getOverview");
        return {};
      },
      async createIssue() {
        calls.push("createIssue");
        return {};
      },
      async reopenIssue() {
        calls.push("reopenIssue");
        return {};
      },
    } as unknown as PanelData);
    const readAll = async () => {
      await data.getIssues(ctx);
      await data.getOverview(ctx);
    };
    await readAll();
    await readAll();
    expect(calls).toEqual(["getIssues", "getOverview"]);
    for (const write of [() => data.createIssue(ctx, input()), () => data.reopenIssue(ctx, "G-1", "i dalje ne radi")]) {
      calls.length = 0;
      await write();
      await readAll();
      expect(calls.slice(1)).toEqual(["getIssues", "getOverview"]);
    }
  });
});

// ---- Adapter portalV1 --------------------------------------------------------------------------

describe("Adapter portalV1: Fehlermeldungen", () => {
  const KEY = "cpk_live_9f8e7d6c5b4a39281706f5e4d3c2b1a0";
  const ctx: Ctx = { key: new Secret(KEY), userId: "panel-user-1" };
  const ISSUE = {
    id: "9f0c1d2e-0000-4000-8000-000000000002",
    projectId: "p1",
    project: "Sajt",
    title: "Dugme ne radi",
    description: "Klik na dugme ne radi ništa.",
    where: "https://example.com/kontakt",
    severity: "blocking",
    files: [{ fileId: "f1", name: "snimak.png" }],
    status: "reported",
    createdAt: "2026-11-23T10:00:00.000Z",
    createdBy: "Ana",
    updatedAt: "2026-11-23T10:00:00.000Z",
    resolvedAt: null,
    reply: null,
    messages: [],
    canMessage: false,
  };
  let cc: FakeCc;
  let adapter: PortalV1Adapter;

  beforeAll(async () => {
    cc = await startFakeCc();
    adapter = new PortalV1Adapter({ baseUrl: cc.baseUrl, serviceKey: null, timeoutMs: 400 });
  });
  afterEach(() => cc.reset());
  afterAll(async () => cc.close());

  it("GET /issues: Liste durch das Schema, unbekannte Felder fallen weg, der Schlüssel steht nur in der Kopfzeile", async () => {
    cc.on("GET /issues", { status: 200, json: { items: [{ ...ISSUE, internalNote: "geheim" }] } });
    expect(await adapter.getIssues(ctx)).toEqual({ items: [ISSUE] });
    expect(cc.calls[0]?.url).toBe("/api/portal/v1/issues");
    expect(cc.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it("POST /issues: fester Rumpf, Idempotency-Key, Antwort durch das Schema", async () => {
    cc.on("POST /issues", { status: 201, json: ISSUE });
    const created = await adapter.createIssue(
      ctx,
      { projectId: "p1", title: "  Dugme   ne radi ", description: " Klik na dugme ne radi ništa.\r\n", where: " https://example.com/kontakt ", severity: "blocking", fileIds: ["f1", "f1"] },
      "schluessel-0002",
    );
    expect(created).toEqual(ISSUE);
    const call = cc.calls[0];
    expect(call?.url).toBe("/api/portal/v1/issues");
    expect(call?.headers["idempotency-key"]).toBe("schluessel-0002");
    expect(JSON.parse(call?.body ?? "{}")).toEqual({ projectId: "p1", title: "Dugme ne radi", description: "Klik na dugme ne radi ništa.", where: "https://example.com/kontakt", severity: "blocking", fileIds: ["f1"] });

    // ohne Ort und ohne Dateien fehlen beide Felder; ohne Schlüssel erzeugt der Adapter einen
    cc.reset();
    cc.on("POST /issues", { status: 201, json: { ...ISSUE, where: null, files: [] } });
    await adapter.createIssue(ctx, { projectId: "p1", title: "Dugme ne radi", description: "Klik na dugme ne radi ništa.", severity: "minor" });
    expect(JSON.parse(cc.calls[0]?.body ?? "{}")).toEqual({ projectId: "p1", title: "Dugme ne radi", description: "Klik na dugme ne radi ništa.", severity: "minor" });
    expect(cc.calls[0]?.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("offensichtlich falsche Eingaben gehen gar nicht erst hinaus", async () => {
    const ok: IssueInput = { projectId: "p1", title: "Dugme ne radi", description: "Klik na dugme ne radi ništa.", severity: "minor" };
    const bad: Array<[IssueInput, string]> = [
      [{ ...ok, title: "ab" }, "invalid"],
      [{ ...ok, title: "x".repeat(121) }, "invalid"],
      [{ ...ok, description: "kurz" }, "invalid"],
      [{ ...ok, description: "x".repeat(4001) }, "invalid"],
      [{ ...ok, where: "x".repeat(301) }, "invalid"],
      [{ ...ok, severity: "critical" as never }, "invalid"],
      [{ ...ok, fileIds: Array.from({ length: 11 }, (_, i) => `f${i}`) }, "invalid"],
      [{ ...ok, projectId: "../p1" }, "not_found"],
      [{ ...ok, fileIds: ["a/b"] }, "not_found"],
    ];
    for (const [value, expected] of bad) expect(await code(() => adapter.createIssue(ctx, value))).toBe(expected);
    expect(cc.calls).toHaveLength(0);
  });

  it("POST /issues/:id/reopen: feste Adresse, Kommentar im Rumpf; 404 und 409 werden übersetzt", async () => {
    cc.on(`POST /issues/${ISSUE.id}/reopen`, { status: 200, json: ISSUE });
    expect((await adapter.reopenIssue(ctx, ISSUE.id, "  I dalje ne radi. ")).status).toBe("reported");
    expect(cc.calls[0]?.url).toBe(`/api/portal/v1/issues/${ISSUE.id}/reopen`);
    expect(JSON.parse(cc.calls[0]?.body ?? "null")).toEqual({ comment: "I dalje ne radi." });
    expect(cc.calls[0]?.headers["idempotency-key"]).toBeTruthy();

    cc.reset();
    cc.on("POST /issues/G-1/reopen", { status: 409, json: { error: { code: "conflict", message: "nicht behoben" } } });
    expect(await code(() => adapter.reopenIssue(ctx, "G-1", "i dalje ne radi"))).toBe("conflict");
    expect(await code(() => adapter.reopenIssue(ctx, "G-2", "i dalje ne radi"))).toBe("not_found");
    const before = cc.calls.length;
    for (const bad of ["", "a/b", "..", "x".repeat(65)]) expect(await code(() => adapter.reopenIssue(ctx, bad, "i dalje ne radi")), bad).toBe("not_found");
    expect(await code(() => adapter.reopenIssue(ctx, "G-1", "ne"))).toBe("invalid");
    expect(await code(() => adapter.reopenIssue(ctx, "G-1", "x".repeat(1001)))).toBe("invalid");
    expect(cc.calls).toHaveLength(before);
  });

  it("eine Antwort in falscher Form ist eine Störung – keine halb gefüllte Seite", async () => {
    cc.on("GET /issues", { status: 200, json: { items: [{ ...ISSUE, status: "open" }] } });
    expect(await code(() => adapter.getIssues(ctx))).toBe("bad_response");
  });
});
