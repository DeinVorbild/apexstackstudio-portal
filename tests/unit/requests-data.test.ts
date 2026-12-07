import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { withCache } from "@/server/cc/cache";
import { CcError, panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { acceptMockRequestFree, confirmMockInvoice, createMockOffer, declineMockRequest, listMockRequests, setMockRequestWork } from "@/server/cc/mock/adapter";
import type { Ctx, PanelData } from "@/server/cc/panel-data";
import { PortalV1Adapter } from "@/server/cc/portal-v1";
import {
  invoicesSchema,
  meSchema,
  offerSchema,
  offersSchema,
  overviewSchema,
  requestSchema,
  requestsSchema,
} from "@/server/cc/schemas";
import type { PortalRequest, RequestInput } from "@/server/cc/types";
import { Secret } from "@/server/crypto";
import { waitingItems } from "@/components/panel/read/logic";
import { FREE_STEPS, GIFT_STEPS, REQUEST_STEPS, requestStep, workState } from "@/components/panel/write/addons/request-step";
import { isLongOfferText, offerText, OFFER_TEXT_LONG_CHARS } from "@/components/panel/write/billing/offer-text";
import { stepState } from "@/components/panel/write/steps";
import { startFakeCc, type FakeCc } from "../helpers/fake-cc";
import { registerUser } from "../helpers/users";

/**
 * Anfragen „Dodaci“ in der Datenschicht: Verträglichkeit der Schemas mit dem heutigen Control
 * Center, Beispieldaten, Übergänge (sent → offered → accepted; die Rechnung erst nach Leos
 * Bestätigung; zurückziehen nur aus „sent“), Regeln der Eingabe, Rechtetrennung, Zwischenspeicher
 * und die Aufrufe des Adapters „portalV1“.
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

const input = (extra: Partial<RequestInput> = {}): RequestInput => ({
  projectId: A_WEB,
  items: [{ code: "extra-page", title: "Dodatna podstranica" }],
  ...extra,
});

beforeAll(async () => {
  a = panelFor((await registerUser("test", { name: "Ana Test" })).user);
  b = panelFor((await registerUser("zweiter", { name: "Marko Zweiter" })).user);
  c = panelFor((await registerUser("dritter", { name: "Jelena Treća" })).user);
});

// ---- Verträglichkeit: Das Live-Control-Center kennt die neuen Felder noch nicht ------------------

describe("Schemas: Antworten des heutigen Control Centers bleiben gültig", () => {
  // so antwortet das Control Center heute (docs/KUNDENPANEL-SCHNITTSTELLE.md) – ohne die neuen Felder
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
    invoices: { openCount: 1, openCents: 48_400, overdueCount: 0, currency: "EUR" },
    nextExpiry: null,
    nextMaintenance: null,
    chat: { unread: 0 },
  };
  const OLD_OFFER = {
    number: "P-2026-0012",
    date: "2026-11-20",
    validUntil: "2026-12-04",
    status: "sent",
    totalCents: 96_800,
    currency: "EUR",
    project: "Sajt",
    title: null,
    acceptedAt: null,
    acceptedBy: null,
  };

  it("/me ohne features.requests: gültig, der Bereich gilt als aus", () => {
    const me = meSchema.parse(OLD_ME);
    expect(me.features.requests).toBe(false);
    expect(me.features).toMatchObject({ chat: true, files: true, offers: false });
    expect(meSchema.parse({ ...OLD_ME, features: { ...OLD_ME.features, requests: true } }).features.requests).toBe(true);
    // ein verformter Schalter schaltet nichts an
    expect(meSchema.parse({ ...OLD_ME, features: { ...OLD_ME.features, requests: "ja" } }).features.requests).toBe(false);
  });

  it("/overview ohne requests: gültig; mit requests und mit null ebenfalls", () => {
    const old = overviewSchema.parse(OLD_OVERVIEW);
    expect(old.requests ?? null).toBeNull();
    expect(overviewSchema.parse({ ...OLD_OVERVIEW, requests: null }).requests).toBeNull();
    expect(overviewSchema.parse({ ...OLD_OVERVIEW, requests: { openCount: 2 } }).requests).toEqual({ openCount: 2 });
  });

  it("Angebot ohne requestId und invoiceNumber: gültig, beide gelten als null", () => {
    expect(offerSchema.parse(OLD_OFFER)).toMatchObject({ number: "P-2026-0012", requestId: null, invoiceNumber: null });
    const linked = offersSchema.parse({ items: [{ ...OLD_OFFER, status: "accepted", requestId: "Z-1", invoiceNumber: "2026-0050", extra: "weg" }] }).items[0];
    expect(linked).toMatchObject({ requestId: "Z-1", invoiceNumber: "2026-0050" });
    expect(linked).not.toHaveProperty("extra");
  });

  it("Geschenk („Poklon“) und Kennung: fehlen die Felder, ist es ein gewöhnliches Angebot bzw. eine Anfrage ohne Kennung", () => {
    expect(offerSchema.parse(OLD_OFFER)).toMatchObject({ gift: false, valueCents: null });
    expect(offerSchema.parse({ ...OLD_OFFER, totalCents: 0, gift: true, valueCents: 4000 })).toMatchObject({ totalCents: 0, gift: true, valueCents: 4000 });
    expect(offerSchema.parse({ ...OLD_OFFER, totalCents: 0, gift: true, valueCents: null })).toMatchObject({ gift: true, valueCents: null });
    expect(offerSchema.safeParse({ ...OLD_OFFER, gift: "ja" }).success).toBe(false);

    const minimal = { id: "9f0c1d2e-0000-4000-8000-000000000001", projectId: "p1", project: "Sajt", items: [{ code: "other", title: "Nešto drugo" }], status: "accepted", createdAt: "2026-11-23T10:00:00.000Z", createdBy: "Ana" };
    // so liefert es das Control Center: Kennung, Geschenk, Arbeitsstand
    const full = requestSchema.parse({ ...minimal, ref: "Z-2026-0004", gift: true, work: "open" });
    expect(full).toMatchObject({ ref: "Z-2026-0004", gift: true, offerNumber: null, invoiceNumber: null, work: "open" });
    expect(requestSchema.parse(minimal)).toMatchObject({ ref: null, gift: false, work: null });
  });

  it("Text zum Angebot: fehlt er, gilt null; Zeilenumbrüche bleiben; für die Anzeige zählt nur Text mit Inhalt", () => {
    expect(offerSchema.parse(OLD_OFFER)).toMatchObject({ description: null });
    expect(offerSchema.parse({ ...OLD_OFFER, description: null }).description).toBeNull();
    expect(offerSchema.parse({ ...OLD_OFFER, description: "Šta radimo:\n• dugme\n• ekran" }).description).toBe("Šta radimo:\n• dugme\n• ekran");
    expect(offerSchema.safeParse({ ...OLD_OFFER, description: 5 }).success).toBe(false);

    expect(offerText("  Dvije stavke.\r\nRok: dvije sedmice.  ")).toBe("Dvije stavke.\nRok: dvije sedmice.");
    for (const empty of [null, undefined, "", "  \n ", 7 as unknown as string]) expect(offerText(empty)).toBeNull();
    // kurz steht ganz da; lang (viele Zeichen oder viele Zeilen) zeigt zuerst nur den Anfang
    expect(isLongOfferText("Kratak opis.")).toBe(false);
    expect(isLongOfferText("a".repeat(OFFER_TEXT_LONG_CHARS))).toBe(false);
    expect(isLongOfferText("a".repeat(OFFER_TEXT_LONG_CHARS + 1))).toBe(true);
    expect(isLongOfferText(Array.from({ length: 8 }, (_, i) => `• stavka ${i + 1}`).join("\n"))).toBe(true);
  });

  it("Arbeitsstand: offen, in Arbeit, fertig – fehlt er oder ist der Wert unbekannt, gilt null; die Anfrage bleibt gültig", () => {
    const accepted = { id: "Z-1", projectId: "p1", project: "Sajt", items: [{ code: "other", title: "Nešto drugo" }], status: "accepted", createdAt: "2026-11-23T10:00:00.000Z", createdBy: "Ana" };
    for (const work of ["open", "in_progress", "done"]) expect(requestSchema.parse({ ...accepted, work }).work).toBe(work);
    expect(requestSchema.parse({ ...accepted, work: null }).work).toBeNull();
    expect(requestSchema.parse(accepted).work).toBeNull();
    // ein Stand, den das Panel (noch) nicht kennt, macht die Liste nicht ungültig
    for (const work of ["paused", 3, {}]) expect(requestSchema.parse({ ...accepted, work }).work).toBeNull();
  });

  it("Anfrage: Pflichtfelder streng, freiwillige Felder dürfen fehlen, unbekannte fallen weg", () => {
    const minimal = { id: "Z-1", projectId: "p1", project: "Sajt", items: [{ code: "other", title: "Nešto drugo" }], status: "sent", createdAt: "2026-11-23T10:00:00.000Z", createdBy: "Ana" };
    expect(requestSchema.parse({ ...minimal, internalNote: "geheim" })).toEqual({ ...minimal, ref: null, note: null, files: [], offerNumber: null, invoiceNumber: null, gift: false, reply: null, work: null, messages: [], canMessage: false });
    expect(requestSchema.safeParse({ ...minimal, id: "a/b" }).success).toBe(false);
    expect(requestSchema.safeParse({ ...minimal, id: "x".repeat(65) }).success).toBe(false);
    expect(requestSchema.safeParse({ ...minimal, status: "open" }).success).toBe(false);
    expect(requestSchema.safeParse({ ...minimal, items: "alles" }).success).toBe(false);
  });

  it("Startseite „Čeka na tebe“: Anfragen mit Angebot zählen nicht doppelt – das Angebot steht dort schon", () => {
    const features = { websites: true, visitors: true, uptime: true, domains: true, apps: true, invoices: true, reports: true, chat: true, files: true, offers: true, approvals: true, activity: true, requests: true };
    const overview = overviewSchema.parse({ ...OLD_OVERVIEW, offers: { openCount: 1 }, requests: { openCount: 1 } });
    expect(waitingItems(overview, features)).toEqual([{ kind: "offers", count: 1, href: "/ponude-i-racuni" }]);
    expect(waitingItems(overviewSchema.parse(OLD_OVERVIEW), features)).toEqual([]);
  });
});

// ---- Beispieldaten -------------------------------------------------------------------------------

describe("Beispieldaten: Anfragen in jedem Stand", () => {
  it("Kunde A: gesendet, Angebot liegt vor, angenommen (Rechnung steht aus), Geschenk angenommen, kostenlos ohne Angebot, angenommen mit Rechnung, abgelehnt mit Antwort – neueste zuerst", async () => {
    const requests = (await a.getRequests()).items;
    expect(requests.map((r) => [r.id, r.status, r.invoiceNumber, r.gift])).toEqual([
      ["Z-1004", "sent", null, false],
      ["Z-1003", "offered", null, false],
      ["Z-1005", "accepted", null, false],
      ["Z-1006", "accepted", null, true],
      ["Z-1007", "accepted", null, true],
      ["Z-1002", "accepted", "2026-0042", false],
      ["Z-1001", "declined", null, false],
    ]);
    // im Beispielmodus ist die Kennung für den Kunden die Kennung der Anfrage
    expect(requests.every((r) => r.ref === r.id)).toBe(true);
    // Arbeitsstand: nur angenommene Anfragen haben einen – bezahlt und kostenlos je eine in Arbeit und eine fertig
    expect(requests.map((r) => [r.id, r.work])).toEqual([
      ["Z-1004", null],
      ["Z-1003", null],
      ["Z-1005", "in_progress"],
      ["Z-1006", "in_progress"],
      ["Z-1007", "done"],
      ["Z-1002", "done"],
      ["Z-1001", null],
    ]);
    expect([...requests].sort((x, y) => y.createdAt.localeCompare(x.createdAt))).toEqual(requests);

    const offers = (await a.getOffers()).items;
    const invoices = (await a.getInvoices()).items;
    const [sent, offered, waiting, gifted, free, accepted, declined] = requests;

    // Geschenk („Poklon“): Das Angebot ist angenommen, kostet nichts, nennt den regulären Wert – und nie eine Rechnung
    const present = offers.find((o) => o.number === gifted?.offerNumber);
    expect(present).toMatchObject({ number: "P-2026-0013", status: "accepted", requestId: "Z-1006", totalCents: 0, gift: true, valueCents: 4_000, invoiceNumber: null });
    // ohne Angebot kostenlos angenommen: kein Angebot, keine Rechnung, eine kurze Antwort
    expect(free).toMatchObject({ offerNumber: null, invoiceNumber: null, gift: true });
    expect(free?.reply).toMatch(/\S/);

    // angenommen, aber die Rechnung steht noch aus: Das Angebot ist angenommen und nennt keine Rechnung
    const pending = offers.find((o) => o.number === waiting?.offerNumber);
    expect(pending).toMatchObject({ number: "P-2026-0011", status: "accepted", requestId: "Z-1005", invoiceNumber: null, acceptedBy: "Ana Test" });
    expect(invoices.map((i) => i.number).sort()).toEqual(["2026-0031", "2026-0042"]);

    expect(sent).toMatchObject({ offerNumber: null, invoiceNumber: null, reply: null, project: "Web-sajt", createdBy: "Ana Test" });
    expect(sent?.files).toEqual([{ fileId: A_FILE, name: "logo.svg" }]);

    // das passende Angebot ist offen und zeigt auf die Anfrage
    const open = offers.find((o) => o.number === offered?.offerNumber);
    expect(open).toMatchObject({ number: "P-2026-0012", status: "sent", requestId: "Z-1003", invoiceNumber: null });
    expect(offered?.invoiceNumber).toBeNull();

    // angenommen: Angebot angenommen, Rechnung steht in der Liste der Rechnungen
    const done = offers.find((o) => o.number === accepted?.offerNumber);
    expect(done).toMatchObject({ status: "accepted", requestId: "Z-1002", invoiceNumber: "2026-0042", acceptedBy: "Ana Test" });
    expect(accepted?.invoiceNumber).toBe("2026-0042");
    expect(invoices.find((i) => i.number === "2026-0042")).toMatchObject({ totalCents: done?.totalCents, currency: done?.currency });

    expect(declined?.reply).toMatch(/\S/);
    expect(declined).toMatchObject({ offerNumber: null, invoiceNumber: null });

    // jede Anfrage gehört zu einem Projekt des Kunden; Codes und Titel haben die vereinbarte Form
    const projects = new Set((await a.getProjects()).items.map((p) => p.id));
    for (const r of requests) {
      expect(projects.has(r.projectId)).toBe(true);
      expect(r.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      expect(r.items.length).toBeGreaterThanOrEqual(1);
      for (const item of r.items) {
        expect(item.code).toMatch(/^[a-z0-9-]{2,40}$/);
        expect(item.title.length).toBeGreaterThan(0);
        expect(item.title.length).toBeLessThanOrEqual(120);
      }
    }
  });

  it("die Antworten bestehen die Prüfung, die auch für das echte Control Center gilt", async () => {
    for (const panel of [a, b, c]) {
      const checks: Array<[{ parse: (v: unknown) => unknown }, unknown]> = [
        [meSchema, await panel.getMe()],
        [overviewSchema, await panel.getOverview()],
        [requestsSchema, await panel.getRequests()],
        [offersSchema, await panel.getOffers()],
        [invoicesSchema, await panel.getInvoices()],
      ];
      // die Prüfung darf nichts wegwerfen oder ergänzen müssen
      for (const [schema, value] of checks) expect(schema.parse(value)).toEqual(value);
    }
  });

  it("features und Überblick: A und B haben den Bereich, C nicht; gezählt wird nur „Angebot liegt vor“", async () => {
    expect((await a.getMe()).features.requests).toBe(true);
    expect((await b.getMe()).features.requests).toBe(true);
    expect((await c.getMe()).features.requests).toBe(false);
    expect((await a.getOverview()).requests).toEqual({ openCount: 1 });
    expect((await b.getOverview()).requests).toEqual({ openCount: 0 });
    expect((await c.getOverview()).requests).toBeNull();
    expect((await c.getRequests()).items).toEqual([]);
    // das offene Angebot zählt wie bisher genau einmal
    expect((await a.getOverview()).offers).toEqual({ openCount: 1 });
  });

  it("Kunde B hat eine eigene Anfrage; keiner sieht die des anderen", async () => {
    const mine = (await b.getRequests()).items;
    expect(mine.map((r) => [r.id, r.status, r.project, r.createdBy])).toEqual([["Z-2001", "sent", "Website", "Marko Zweiter"]]);
    const dataA = JSON.stringify(await a.getRequests());
    const dataB = JSON.stringify(mine);
    for (const mark of ["Z-2001", "Marko Zweiter", "Zusätzliche Unterseite", B_WEB]) expect(dataA).not.toContain(mark);
    for (const mark of ["Z-1001", "Z-1004", "Ana Test", "Web-sajt", "P-2026-0012", A_WEB]) expect(dataB).not.toContain(mark);
  });

  it("empty: keine Anfragen", async () => {
    process.env.APEX_CC_MOCK_CASE = "empty";
    panelData().clear();
    expect((await a.getRequests()).items).toEqual([]);
    expect(await code(() => a.createRequest(input()))).toBe("not_found");
    delete process.env.APEX_CC_MOCK_CASE;
    panelData().clear();
  });
});

// ---- Regeln der Eingabe ------------------------------------------------------------------------

describe("Anfrage anlegen: Regeln", () => {
  it("legt eine Anfrage im Stand „sent“ an – mit Text, Dateien und dem Namen des Benutzers", async () => {
    const before = (await a.getRequests()).items.length;
    const created = await a.createRequest(
      input({ items: [{ code: "extra-page", title: "  Dodatna podstranica " }, { code: "other", title: "Nešto drugo" }], note: "  Stranica „O nama“.\r\nSa fotografijama.  ", fileIds: [A_FILE, A_FILE] }),
    );
    expect(created).toMatchObject({
      projectId: A_WEB,
      project: "Web-sajt",
      items: [{ code: "extra-page", title: "Dodatna podstranica" }, { code: "other", title: "Nešto drugo" }],
      note: "Stranica „O nama“.\nSa fotografijama.",
      files: [{ fileId: A_FILE, name: "logo.svg" }],
      status: "sent",
      createdBy: "Ana Test",
      offerNumber: null,
      invoiceNumber: null,
      reply: null,
    });
    expect(created.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(Date.parse(created.createdAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(requestSchema.parse(created)).toEqual(created);

    // sofort in der Liste, an erster Stelle (der Zwischenspeicher des Benutzers ist verworfen)
    const list = (await a.getRequests()).items;
    expect(list).toHaveLength(before + 1);
    expect(list[0]).toEqual(created);
    // ohne Text: null, nicht ""
    expect((await a.createRequest(input({ note: "   " }))).note).toBeNull();
  });

  it("1 bis 8 Einträge, Code und Titel in der vereinbarten Form, Text bis 2000 Zeichen, höchstens 10 Dateien", async () => {
    const before = (await a.getRequests()).items.length;
    const item = { code: "extra-page", title: "Dodatna podstranica" };
    const bad: Array<[Partial<RequestInput>, Record<string, string>]> = [
      [{ items: [] }, { items: "required" }],
      [{ items: Array.from({ length: 9 }, () => item) }, { items: "too_many" }],
      [{ items: [{ code: "Extra", title: "x" }] }, { items: "format" }],
      [{ items: [{ code: "x", title: "x" }] }, { items: "format" }],
      [{ items: [{ code: "a".repeat(41), title: "x" }] }, { items: "format" }],
      [{ items: [{ code: "extra page", title: "x" }] }, { items: "format" }],
      [{ items: [{ code: "extra-page", title: "   " }] }, { items: "format" }],
      [{ items: [{ code: "extra-page", title: "x".repeat(121) }] }, { items: "format" }],
      [{ note: "x".repeat(2001) }, { note: "too_long" }],
      [{ fileIds: Array.from({ length: 11 }, (_, i) => `datei-${i}`) }, { fileIds: "too_many" }],
    ];
    for (const [extra, fields] of bad) {
      const err = await a.createRequest(input(extra)).catch((e: unknown) => e);
      expect(err, JSON.stringify(fields)).toMatchObject({ code: "invalid", fields });
    }
    // die Grenzen selbst gehen
    const edge = await a.createRequest(input({ items: Array.from({ length: 8 }, (_, i) => ({ code: `kod-${i}`, title: "x".repeat(120) })), note: "x".repeat(2000) }));
    expect(edge.items).toHaveLength(8);
    expect((await a.getRequests()).items).toHaveLength(before + 1);
  });

  it("fremdes oder unbekanntes Projekt und fremde Datei: gibt es nicht (404) – nichts wird angelegt", async () => {
    const beforeA = (await a.getRequests()).items.length;
    const beforeB = (await b.getRequests()).items.length;
    expect(await code(() => a.createRequest(input({ projectId: B_WEB })))).toBe("not_found");
    expect(await code(() => b.createRequest(input({ projectId: A_WEB })))).toBe("not_found");
    expect(await code(() => a.createRequest(input({ projectId: "a0000000-0000-4000-8000-000000000099" })))).toBe("not_found");
    expect(await code(() => a.createRequest(input({ fileIds: [B_FILE] })))).toBe("not_found");
    expect(await code(() => b.createRequest(input({ projectId: B_WEB, fileIds: [A_FILE] })))).toBe("not_found");
    expect(await code(() => a.createRequest(input({ fileIds: [A_FILE, "gibt-es-nicht"] })))).toBe("not_found");
    expect((await a.getRequests()).items).toHaveLength(beforeA);
    expect((await b.getRequests()).items).toHaveLength(beforeB);
  });

  it("derselbe Idempotency-Key: dieselbe Anfrage, keine zweite; für einen anderen Aufruf: 409", async () => {
    const before = (await a.getRequests()).items.length;
    const key = "doppelklick-0001";
    const first = await a.createRequest(input({ note: "nur einmal" }), key);
    const second = await a.createRequest(input({ note: "nur einmal" }), key);
    expect(second).toEqual(first);
    const [x, y] = await Promise.all([a.createRequest(input({ note: "gleichzeitig" }), "doppelklick-0002"), a.createRequest(input({ note: "gleichzeitig" }), "doppelklick-0002")]);
    expect(x?.id).toBe(y?.id);
    expect((await a.getRequests()).items).toHaveLength(before + 2);
    expect(await code(() => a.sendChatMessage("anderer Aufruf", [], key))).toBe("conflict");
    // ein anderer Benutzer mit demselben Schlüssel bekommt seine eigene Anfrage
    const colleague = panelFor((await registerUser("test", { name: "Kolega Test" })).user);
    expect((await colleague.createRequest(input({ note: "nur einmal" }), key)).id).not.toBe(first.id);
  });
});

// ---- Übergänge ---------------------------------------------------------------------------------

describe("Ablauf: gesendet → Angebot → angenommen → Leo bestätigt die Rechnung", () => {
  let request: PortalRequest;
  let offerNumber = "";

  it("Leo schickt ein Angebot: die Anfrage steht auf „offered“, das Angebot ist offen und verknüpft", async () => {
    request = await a.createRequest(input({ projectId: A_APP, items: [{ code: "app-language", title: "Dodatni jezik u aplikaciji" }], note: "Engleski." }));
    const openBefore = (await a.getOverview()).requests?.openCount ?? 0;
    const offersBefore = (await a.getOverview()).offers?.openCount ?? 0;

    const made = createMockOffer(request.id, 12_000, { title: "Engleski u aplikaciji" });
    offerNumber = made.offer.number;
    expect(made.customerKey).toBe("test");
    expect(offerNumber).toMatch(/^P-\d{4}-\d+$/);

    // ohne Wartezeit sichtbar, obwohl ein Skript die Daten von außen geändert hat
    const now = (await a.getRequests()).items.find((r) => r.id === request.id);
    expect(now).toMatchObject({ status: "offered", offerNumber, invoiceNumber: null });
    const offer = (await a.getOffers()).items.find((o) => o.number === offerNumber);
    expect(offer).toMatchObject({ status: "sent", totalCents: 12_000, currency: "EUR", project: "Mobilna aplikacija", title: "Engleski u aplikaciji", requestId: request.id, invoiceNumber: null, acceptedAt: null });
    expect(offer?.validUntil && offer.validUntil > (offer?.date ?? "")).toBe(true);
    expect((await a.getOverview()).requests).toEqual({ openCount: openBefore + 1 });
    expect((await a.getOverview()).offers).toEqual({ openCount: offersBefore + 1 });
    expect((await a.getOfferPdf(offerNumber)).mime).toBe("application/pdf");

    // ein zweites Angebot oder eine Ablehnung geht jetzt nicht mehr; zurückziehen auch nicht
    expect(() => createMockOffer(request.id, 5_000)).toThrow(/offered/);
    expect(() => declineMockRequest(request.id, "zu spät")).toThrow(/offered/);
    expect(await code(() => a.withdrawRequest(request.id))).toBe("conflict");
  });

  it("annehmen: KEINE Rechnung – Angebot und Anfrage sind angenommen, die Rechnung steht noch aus", async () => {
    const invoicesBefore = (await a.getInvoices()).items;
    const overviewBefore = await a.getOverview();
    const accepted = await a.acceptOffer(offerNumber);
    expect(accepted).toMatchObject({ number: offerNumber, status: "accepted", acceptedBy: "Ana Test", requestId: request.id, invoiceNumber: null });

    // nichts in der Liste der Rechnungen, keine Nummer an Angebot und Anfrage
    expect((await a.getInvoices()).items).toEqual(invoicesBefore);
    expect((await a.getOffers()).items.find((o) => o.number === offerNumber)).toMatchObject({ status: "accepted", invoiceNumber: null });
    expect((await a.getRequests()).items.find((r) => r.id === request.id)).toMatchObject({ status: "accepted", offerNumber, invoiceNumber: null });

    // der Überblick: keine neue Rechnung; das Angebot wartet nicht mehr auf den Kunden
    const overview = await a.getOverview();
    expect(overview.invoices).toEqual(overviewBefore.invoices);
    expect(overview.requests?.openCount).toBe((overviewBefore.requests?.openCount ?? 0) - 1);
    expect(overview.offers?.openCount).toBe((overviewBefore.offers?.openCount ?? 0) - 1);

    // einmalig; zurückziehen geht nicht mehr
    expect(await code(() => a.acceptOffer(offerNumber))).toBe("conflict");
    expect(await code(() => b.acceptOffer(offerNumber))).toBe("not_found");
    expect(await code(() => a.withdrawRequest(request.id))).toBe("conflict");
    expect((await a.getInvoices()).items).toEqual(invoicesBefore);
  });

  it("Leo bestätigt die Rechnung: jetzt steht sie in der Liste, an Angebot und Anfrage vermerkt – ohne Wartezeit sichtbar", async () => {
    // die Listen liegen im Zwischenspeicher des Benutzers …
    const invoicesBefore = (await a.getInvoices()).items;
    const overviewBefore = await a.getOverview();
    expect((await a.getRequests()).items.find((r) => r.id === request.id)?.invoiceNumber).toBeNull();

    const confirmed = confirmMockInvoice(request.id);
    expect(confirmed).toMatchObject({ customerKey: "test", offerNumber });
    expect(confirmed.invoice.number).toMatch(/^\d{4}-\d+$/);
    const invoiceNumber = confirmed.invoice.number;

    // … und sind nach der Bestätigung verworfen: Rechnung da, Nummern gesetzt
    const invoices = (await a.getInvoices()).items;
    expect(invoices).toHaveLength(invoicesBefore.length + 1);
    const invoice = invoices.find((i) => i.number === invoiceNumber);
    expect(invoice).toMatchObject({ status: "open", totalCents: 12_000, paidCents: 0, currency: "EUR", project: "Mobilna aplikacija" });
    expect(invoice?.issueDate).toBe(new Date().toISOString().slice(0, 10));
    expect((invoice?.dueDate ?? "") > (invoice?.issueDate ?? "")).toBe(true);
    expect(invoicesBefore.some((i) => i.number === invoiceNumber)).toBe(false);
    expect((await a.getInvoicePdf(invoiceNumber)).mime).toBe("application/pdf");
    expect((await a.getOffers()).items.find((o) => o.number === offerNumber)).toMatchObject({ status: "accepted", invoiceNumber, acceptedBy: "Ana Test" });
    expect((await a.getRequests()).items.find((r) => r.id === request.id)).toMatchObject({ status: "accepted", offerNumber, invoiceNumber });

    // der Überblick rechnet die neue Rechnung mit
    const overview = await a.getOverview();
    expect(overview.invoices?.openCount).toBe((overviewBefore.invoices?.openCount ?? 0) + 1);
    expect(overview.invoices?.openCents).toBe((overviewBefore.invoices?.openCents ?? 0) + 12_000);

    // einmalig – und für den anderen Kunden gibt es weder Angebot noch Rechnung
    expect(() => confirmMockInvoice(request.id)).toThrow(/hat schon die Rechnung/);
    expect((await a.getInvoices()).items).toHaveLength(invoicesBefore.length + 1);
    expect(await code(() => b.getInvoicePdf(invoiceNumber))).toBe("not_found");
    expect(JSON.stringify(await b.getInvoices())).not.toContain(invoiceNumber);
  });

  it("Rechnung bestätigen geht nur nach der Annahme: nicht aus gesendet, Angebot liegt vor, abgelehnt, zurückgezogen", async () => {
    const invoicesBefore = (await a.getInvoices()).items.length;
    const fresh = await a.createRequest(input({ note: "noch ohne Angebot" }));
    expect(() => confirmMockInvoice(fresh.id)).toThrow(/„sent“.*erst bestätigen/);
    createMockOffer(fresh.id, 5_000);
    expect(() => confirmMockInvoice(fresh.id)).toThrow(/„offered“/);
    expect(() => confirmMockInvoice("Z-1001")).toThrow(/„declined“/);
    const closed = await a.createRequest(input({ note: "zurückgezogen" }));
    await a.withdrawRequest(closed.id);
    expect(() => confirmMockInvoice(closed.id)).toThrow(/„closed“/);
    expect(() => confirmMockInvoice("Z-0000")).toThrow(/gibt es nicht/);
    // die Anfrage mit bestätigter Rechnung aus den Beispielen: keine zweite
    expect(() => confirmMockInvoice("Z-1002")).toThrow(/hat schon die Rechnung 2026-0042/);
    expect((await a.getInvoices()).items).toHaveLength(invoicesBefore);
  });

  it("Beispiele: das offene Angebot annehmen – keine Rechnung; die angenommene Anfrage ohne Rechnung bestätigen – Rechnung", async () => {
    const invoicesBefore = (await a.getInvoices()).items.length;
    const accepted = await a.acceptOffer("P-2026-0012");
    expect(accepted.invoiceNumber).toBeNull();
    expect((await a.getRequests()).items.find((r) => r.id === "Z-1003")).toMatchObject({ status: "accepted", invoiceNumber: null });
    expect((await a.getInvoices()).items).toHaveLength(invoicesBefore);
    const first = confirmMockInvoice("Z-1003");
    expect((await a.getRequests()).items.find((r) => r.id === "Z-1003")).toMatchObject({ status: "accepted", invoiceNumber: first.invoice.number });
    expect((await a.getInvoices()).items.find((i) => i.number === first.invoice.number)).toMatchObject({ totalCents: 96_800, status: "open" });

    // Z-1005 ist in den Beispielen schon angenommen (ohne Eintrag im veränderlichen Teil): Annahme bleibt, Rechnung kommt dazu
    const second = confirmMockInvoice("Z-1005");
    expect(second.offerNumber).toBe("P-2026-0011");
    expect((await a.getOffers()).items.find((o) => o.number === "P-2026-0011")).toMatchObject({ status: "accepted", acceptedBy: "Ana Test", invoiceNumber: second.invoice.number });
    expect((await a.getRequests()).items.find((r) => r.id === "Z-1005")).toMatchObject({ status: "accepted", invoiceNumber: second.invoice.number });
    expect((await a.getInvoices()).items.find((i) => i.number === second.invoice.number)).toMatchObject({ totalCents: 14_900, project: "Web-sajt" });
    expect((await a.getInvoices()).items).toHaveLength(invoicesBefore + 2);
    expect(second.invoice.number).not.toBe(first.invoice.number);
  });

  it("liefert das Control Center die Rechnung doch schon bei der Annahme („automatisch“), versteht die Datenschicht das weiter", async () => {
    const auto = await a.createRequest(input({ note: "automatisch" }));
    const { offer } = createMockOffer(auto.id, 7_500);
    process.env.APEX_CC_MOCK_CASE = "auto_invoice";
    const accepted = await a.acceptOffer(offer.number);
    delete process.env.APEX_CC_MOCK_CASE;
    expect(accepted.invoiceNumber).toMatch(/^\d{4}-\d+$/);
    expect((await a.getRequests()).items.find((r) => r.id === auto.id)).toMatchObject({ status: "accepted", invoiceNumber: accepted.invoiceNumber });
    expect((await a.getInvoices()).items.find((i) => i.number === accepted.invoiceNumber)).toMatchObject({ totalCents: 7_500, status: "open" });
    expect(() => confirmMockInvoice(auto.id)).toThrow(/hat schon die Rechnung/);
  });

  it("Text zum Angebot: das Beispiel-Angebot begründet den Preis in mehreren Absätzen; ein neues Angebot trägt Leos Text, ohne Text bleibt er leer", async () => {
    const offers = (await a.getOffers()).items;
    const open = offers.find((o) => o.number === "P-2026-0012");
    expect(open?.description).toMatch(/Šta radimo:/);
    expect(open?.description?.split("\n\n").length).toBeGreaterThanOrEqual(4);
    expect(isLongOfferText(open?.description ?? "")).toBe(true);
    expect(offers.find((o) => o.number === "P-2026-0009")?.description ?? null).toBeNull();

    const wish = await a.createRequest(input({ note: "mit Begründung" }));
    const { offer } = createMockOffer(wish.id, 18_000, { description: "  Nova podstranica „Cjenovnik“.\r\nU cijenu ulaze dizajn i unos teksta.  " });
    expect((await a.getOffers()).items.find((o) => o.number === offer.number)?.description).toBe("Nova podstranica „Cjenovnik“.\nU cijenu ulaze dizajn i unos teksta.");
    const plain = await a.createRequest(input({ note: "ohne Begründung" }));
    const bare = createMockOffer(plain.id, 9_000);
    expect((await a.getOffers()).items.find((o) => o.number === bare.offer.number)?.description ?? null).toBeNull();
    // höchstens 4000 Zeichen
    const long = await a.createRequest(input({ note: "sehr langer Text" }));
    const made = createMockOffer(long.id, 9_000, { description: "x".repeat(5000) });
    expect((await a.getOffers()).items.find((o) => o.number === made.offer.number)?.description).toHaveLength(4000);
  });

  it("Geschenk („Poklon“): der Kunde nimmt es an wie jedes Angebot – es entsteht nie eine Rechnung, auch nicht „automatisch“", async () => {
    const wish = await a.createRequest(input({ note: "als Geschenk" }));
    expect(wish).toMatchObject({ gift: false, ref: wish.id });
    const { offer } = createMockOffer(wish.id, 4_000, { gift: true });
    expect(offer).toMatchObject({ totalCents: 0, gift: true, valueCents: 4_000 });
    expect((await a.getOffers()).items.find((o) => o.number === offer.number)).toMatchObject({ status: "sent", totalCents: 0, gift: true, valueCents: 4_000 });
    expect((await a.getRequests()).items.find((r) => r.id === wish.id)).toMatchObject({ status: "offered", gift: true, offerNumber: offer.number });

    const invoicesBefore = (await a.getInvoices()).items;
    process.env.APEX_CC_MOCK_CASE = "auto_invoice";
    const accepted = await a.acceptOffer(offer.number);
    delete process.env.APEX_CC_MOCK_CASE;
    expect(accepted).toMatchObject({ status: "accepted", gift: true, invoiceNumber: null });
    expect((await a.getRequests()).items.find((r) => r.id === wish.id)).toMatchObject({ status: "accepted", gift: true, invoiceNumber: null });
    expect(() => confirmMockInvoice(wish.id)).toThrow(/kostenlos/);
    expect((await a.getInvoices()).items).toEqual(invoicesBefore);

    // ohne Wert verschenkt: der Wert bleibt leer
    const plain = await a.createRequest(input({ note: "Geschenk ohne Wert" }));
    expect(createMockOffer(plain.id, 0, { gift: true }).offer).toMatchObject({ totalCents: 0, gift: true, valueCents: null });
    for (const cents of [-5, 12.5, Number.NaN]) {
      const other = await a.createRequest(input({ note: `falscher Wert ${String(cents)}` }));
      expect(() => createMockOffer(other.id, cents, { gift: true })).toThrow(/Cent/);
    }
  });

  it("kostenlos annehmen ohne Angebot: aus „sent“ und aus der eigenen Ablehnung – kein Angebot, nie eine Rechnung", async () => {
    const small = await a.createRequest(input({ note: "eine Kleinigkeit" }));
    const overviewBefore = await a.getOverview();
    const offersBefore = (await a.getOffers()).items;
    expect(acceptMockRequestFree(small.id, "  Radimo bez naknade.  ").request).toMatchObject({ status: "accepted", gift: true, reply: "Radimo bez naknade." });
    expect((await a.getRequests()).items.find((r) => r.id === small.id)).toMatchObject({
      status: "accepted",
      gift: true,
      offerNumber: null,
      invoiceNumber: null,
      reply: "Radimo bez naknade.",
    });
    // kein Angebot, keine Rechnung, nichts wartet auf den Kunden
    expect((await a.getOffers()).items).toEqual(offersBefore);
    const overview = await a.getOverview();
    expect([overview.offers, overview.invoices]).toEqual([overviewBefore.offers, overviewBefore.invoices]);
    expect(overview.requests?.openCount).toBe(overviewBefore.requests?.openCount);
    expect(() => confirmMockInvoice(small.id)).toThrow(/kostenlos/);
    expect(await code(() => a.withdrawRequest(small.id))).toBe("conflict");
    expect(() => acceptMockRequestFree(small.id)).toThrow(/nur aus/);
    expect((await b.getRequests()).items.some((r) => r.id === small.id)).toBe(false);

    // versehentlich abgelehnt („Ok“): lässt sich als kostenlos angenommen richtigstellen, die Antwort wird ersetzt
    const wrong = await a.createRequest(input({ note: "versehentlich abgelehnt" }));
    declineMockRequest(wrong.id, "Ok");
    expect((await a.getRequests()).items.find((r) => r.id === wrong.id)).toMatchObject({ status: "declined", gift: false, reply: "Ok" });
    acceptMockRequestFree(wrong.id);
    expect((await a.getRequests()).items.find((r) => r.id === wrong.id)).toMatchObject({ status: "accepted", gift: true, offerNumber: null, reply: null });

    // nicht, wenn schon ein Angebot vorliegt, es abgelaufen ist oder der Kunde zurückgezogen hat
    const priced = await a.createRequest(input({ note: "mit Angebot" }));
    createMockOffer(priced.id, 5_000);
    expect(() => acceptMockRequestFree(priced.id)).toThrow(/nur aus/);
    const late = await a.createRequest(input({ note: "Angebot abgelaufen" }));
    createMockOffer(late.id, 5_000, { validDays: -1 });
    expect(() => acceptMockRequestFree(late.id)).toThrow(/nur aus/);
    const gone = await a.createRequest(input({ note: "zurückgezogen" }));
    await a.withdrawRequest(gone.id);
    expect(() => acceptMockRequestFree(gone.id)).toThrow(/nur aus/);
    expect(() => acceptMockRequestFree("Z-0000")).toThrow(/gibt es nicht/);
  });

  it("Arbeitsstand: Leo setzt ihn nur an angenommenen Anfragen – offen → in Arbeit → fertig, ohne Wartezeit sichtbar", async () => {
    const job = await a.createRequest(input({ note: "wird bearbeitet" }));
    expect(job.work).toBeNull();
    expect(() => setMockRequestWork(job.id, "in_progress")).toThrow(/nur angenommene/);
    const { offer } = createMockOffer(job.id, 6_000);
    expect(() => setMockRequestWork(job.id, "in_progress")).toThrow(/nur angenommene/);
    await a.acceptOffer(offer.number);
    const work = async () => (await a.getRequests()).items.find((r) => r.id === job.id)?.work;
    expect(await work()).toBe("open");

    expect(setMockRequestWork(job.id, "in_progress").request.work).toBe("in_progress");
    expect(await work()).toBe("in_progress");
    setMockRequestWork(job.id, "done");
    expect(await work()).toBe("done");
    // die Rechnung hängt nicht am Arbeitsstand: fertig, aber noch ohne Rechnung
    expect((await a.getRequests()).items.find((r) => r.id === job.id)).toMatchObject({ status: "accepted", invoiceNumber: null, work: "done" });
    setMockRequestWork(job.id, "open");
    expect(await work()).toBe("open");

    // auch kostenlos angenommene Anfragen haben einen Arbeitsstand
    const free = await a.createRequest(input({ note: "kostenlos, wird bearbeitet" }));
    expect(acceptMockRequestFree(free.id).request.work).toBe("open");
    setMockRequestWork(free.id, "in_progress");
    expect((await a.getRequests()).items.find((r) => r.id === free.id)).toMatchObject({ status: "accepted", gift: true, work: "in_progress" });

    expect(() => setMockRequestWork("Z-0000", "done")).toThrow(/gibt es nicht/);
    expect(() => setMockRequestWork("Z-1001", "done")).toThrow(/nur angenommene/);
    // @ts-expect-error – ein unbekannter Stand wird abgewiesen
    expect(() => setMockRequestWork(job.id, "paused")).toThrow(/open, in_progress oder done/);
    expect((await b.getRequests()).items.some((r) => r.id === job.id)).toBe(false);
  });

  it("abgelaufenes Angebot: lässt sich nicht annehmen, die Anfrage gilt als abgelehnt", async () => {
    const late = await a.createRequest(input({ note: "kommt zu spät" }));
    const made = createMockOffer(late.id, 9_900, { validDays: -1 });
    expect((await a.getOffers()).items.find((o) => o.number === made.offer.number)?.status).toBe("expired");
    expect((await a.getRequests()).items.find((r) => r.id === late.id)).toMatchObject({ status: "declined", offerNumber: made.offer.number, invoiceNumber: null });
    expect(await code(() => a.acceptOffer(made.offer.number))).toBe("conflict");
    expect(await code(() => a.withdrawRequest(late.id))).toBe("conflict");
  });
});

describe("Zurückziehen: nur aus dem Stand „sent“", () => {
  it("gesendet → zurückgezogen (closed); danach und in jedem anderen Stand 409", async () => {
    const mine = await a.createRequest(input({ note: "doch nicht" }));
    const closed = await a.withdrawRequest(mine.id);
    expect(closed).toMatchObject({ id: mine.id, status: "closed", offerNumber: null, invoiceNumber: null });
    expect((await a.getRequests()).items.find((r) => r.id === mine.id)?.status).toBe("closed");
    expect(await code(() => a.withdrawRequest(mine.id))).toBe("conflict");
    // zurückgezogen: Leo kann kein Angebot mehr schicken
    expect(() => createMockOffer(mine.id, 1_000)).toThrow(/closed/);

    // Beispiele: angenommen und abgelehnt lassen sich nicht zurückziehen
    expect(await code(() => a.withdrawRequest("Z-1002"))).toBe("conflict");
    expect(await code(() => a.withdrawRequest("Z-1001"))).toBe("conflict");
    expect((await a.getRequests()).items.find((r) => r.id === "Z-1001")?.status).toBe("declined");
  });

  it("von ApexStack abgelehnt: Stand „declined“ mit Antwort, danach kein Zurückziehen", async () => {
    const mine = await a.createRequest(input({ note: "wird abgelehnt" }));
    declineMockRequest(mine.id, "  To trenutno ne radimo.  ");
    expect((await a.getRequests()).items.find((r) => r.id === mine.id)).toMatchObject({ status: "declined", reply: "To trenutno ne radimo.", offerNumber: null });
    expect(await code(() => a.withdrawRequest(mine.id))).toBe("conflict");
  });

  it("fremde, unbekannte und verformte Kennungen: 404 – die Anfrage des anderen bleibt, wie sie ist", async () => {
    expect(await code(() => a.withdrawRequest("Z-2001"))).toBe("not_found");
    expect(await code(() => b.withdrawRequest("Z-1004"))).toBe("not_found");
    expect(await code(() => a.withdrawRequest("Z-0000"))).toBe("not_found");
    for (const bad of ["", "../Z-1004", "Z 1004", "x".repeat(65), "Z-1004?x=1"]) expect(await code(() => a.withdrawRequest(bad)), bad).toBe("not_found");
    expect((await b.getRequests()).items[0]).toMatchObject({ id: "Z-2001", status: "sent" });
    expect((await a.getRequests()).items.find((r) => r.id === "Z-1004")?.status).toBe("sent");
    // die eigene geht
    expect((await b.withdrawRequest("Z-2001")).status).toBe("closed");
    expect((await a.getRequests()).items.find((r) => r.id === "Z-1004")?.status).toBe("sent");
  });

  it("Werkzeug für Skripte: Liste aller Anfragen, Fehler bei unbekannter Kennung und falschem Betrag", () => {
    const all = listMockRequests();
    expect(all.some((e) => e.customerKey === "test" && e.request.id === "Z-1004")).toBe(true);
    expect(all.some((e) => e.customerKey === "zweiter" && e.request.id === "Z-2001")).toBe(true);
    expect(all.every((e) => e.customerKey !== "dritter")).toBe(true);
    expect(() => createMockOffer("Z-0000", 1_000)).toThrow(/gibt es nicht/);
    for (const cents of [0, -5, 12.5, Number.NaN]) expect(() => createMockOffer("Z-1004", cents)).toThrow(/Cent/);
    expect(all.find((e) => e.request.id === "Z-1004")?.request.status).toBe("sent");
  });
});

describe("Stand in vier Schritten: Poslato → Ponuda → Prihvaćeno → Račun", () => {
  const states = (status: string, hasInvoice: boolean, gift = false, hasOffer = true, work: string | null = null) => {
    const step = requestStep(status, hasInvoice, gift, hasOffer, work);
    return step ? step.steps.map((_, i) => stepState(i, step)) : null;
  };

  it("kostenlos mit Arbeitsstand: statt „Račun“ ist die Arbeit der letzte Schritt – offen, „U radu“ (aktuell), dann springt er auf „Završeno“", () => {
    // Geschenk-Angebot: Poslato → Poklon → Prihvaćeno → Arbeit
    expect(requestStep("accepted", false, true, true, "open")?.steps).toEqual([...GIFT_STEPS, "done"]);
    expect(states("accepted", false, true, true, "open")).toEqual(["done", "done", "done", "open"]);
    expect(requestStep("accepted", false, true, true, "in_progress")?.steps).toEqual([...GIFT_STEPS, "working"]);
    expect(states("accepted", false, true, true, "in_progress")).toEqual(["done", "done", "done", "now"]);
    expect(requestStep("accepted", false, true, true, "done")).toMatchObject({ steps: [...GIFT_STEPS, "done"], finished: true });
    expect(states("accepted", false, true, true, "done")).toEqual(["done", "done", "done", "done"]);

    // ohne Angebot kostenlos angenommen: Poslato → Prihvaćeno → Arbeit
    expect(requestStep("accepted", false, true, false, "in_progress")?.steps).toEqual([...FREE_STEPS, "working"]);
    expect(states("accepted", false, true, false, "in_progress")).toEqual(["done", "done", "now"]);
    expect(states("accepted", false, true, false, "done")).toEqual(["done", "done", "done"]);

    // nie ein Schritt „Račun“ – und ohne Arbeitsstand (oder mit unbekanntem) bleibt es beim bisherigen Weg
    for (const work of ["open", "in_progress", "done"]) expect(requestStep("accepted", false, true, true, work)?.steps).not.toContain("invoice");
    for (const work of [null, "paused"]) expect(requestStep("accepted", false, true, true, work)).toMatchObject({ steps: GIFT_STEPS, finished: true });
  });

  it("bezahlt: der Arbeitsstand ändert die vier Schritte nicht – „Račun“ bleibt der letzte", () => {
    for (const work of ["open", "in_progress", "done", null]) {
      expect(requestStep("accepted", false, false, true, work)?.steps).toEqual(REQUEST_STEPS);
      expect(states("accepted", false, false, true, work)).toEqual(["done", "done", "done", "open"]);
      expect(states("accepted", true, false, true, work)).toEqual(["done", "done", "done", "done"]);
    }
    // solange das Geschenk nur angeboten ist, gibt es noch keinen Arbeits-Schritt
    expect(requestStep("offered", false, true, true, "open")?.steps).toEqual(GIFT_STEPS);
  });

  it("ohne Geschenk sind es immer die vier Schritte", () => {
    for (const status of ["sent", "offered", "accepted"]) expect(requestStep(status, false)?.steps).toEqual(REQUEST_STEPS);
  });

  it("Geschenk („Poklon“): drei Schritte ohne „Račun“ – Angebot liegt vor: „Poklon“ ist der aktuelle; angenommen: alles erledigt", () => {
    expect(requestStep("offered", false, true)?.steps).toEqual(GIFT_STEPS);
    expect(states("offered", false, true)).toEqual(["done", "now", "open"]);
    expect(requestStep("accepted", false, true)?.steps).toEqual(GIFT_STEPS);
    expect(states("accepted", false, true)).toEqual(["done", "done", "done"]);
  });

  it("ohne Angebot kostenlos angenommen: nur „Poslato → Prihvaćeno“, beides erledigt – nichts wartet auf eine Rechnung", () => {
    const step = requestStep("accepted", false, true, false);
    expect(step).toMatchObject({ steps: FREE_STEPS, finished: true, waiting: false });
    expect(states("accepted", false, true, false)).toEqual(["done", "done"]);
  });

  it("gesendet und Angebot liegt vor: der jeweilige Schritt ist der aktuelle", () => {
    expect(states("sent", false)).toEqual(["now", "open", "open", "open"]);
    expect(states("offered", false)).toEqual(["done", "now", "open", "open"]);
  });

  it("angenommen ohne Rechnung: Schritt 3 ist erledigt, „Račun“ noch offen; mit Rechnung ist alles erledigt", () => {
    expect(states("accepted", false)).toEqual(["done", "done", "done", "open"]);
    expect(states("accepted", true)).toEqual(["done", "done", "done", "done"]);
  });

  it("Arbeitsstand in der Karte: nur angenommen zeigt „in Arbeit“ oder „fertig“ – offen, unbekannt und andere Stände zeigen nichts Eigenes", () => {
    expect(workState("accepted", "in_progress")).toBe("in_progress");
    expect(workState("accepted", "done")).toBe("done");
    for (const work of ["open", null, undefined, "paused", ""]) expect(workState("accepted", work)).toBeNull();
    for (const status of ["sent", "offered", "declined", "closed", "unbekannt"]) {
      expect(workState(status, "in_progress")).toBeNull();
      expect(workState(status, "done")).toBeNull();
    }
  });

  it("abgelehnt und zurückgezogen haben keinen Weg mehr", () => {
    expect(states("declined", false)).toBeNull();
    expect(states("closed", false)).toBeNull();
    expect(states("unbekannt", true)).toBeNull();
  });
});

// ---- Zwischenspeicher --------------------------------------------------------------------------

describe("Zwischenspeicher", () => {
  const ctx: Ctx = { key: new Secret("cpk_a_schluessel_1234"), userId: "konto-a" };

  function fake(revision?: () => string) {
    const calls: string[] = [];
    const impl = {
      async getRequests() {
        calls.push("getRequests");
        return { items: [] };
      },
      async getOffers() {
        calls.push("getOffers");
        return { items: [] };
      },
      async getInvoices() {
        calls.push("getInvoices");
        return { items: [] };
      },
      async getOverview() {
        calls.push("getOverview");
        return {};
      },
      async createRequest() {
        calls.push("createRequest");
        return {};
      },
      async withdrawRequest() {
        calls.push("withdrawRequest");
        return {};
      },
      async acceptOffer() {
        calls.push("acceptOffer");
        return {};
      },
    };
    return { calls, data: withCache(impl as unknown as PanelData, revision ? { revision } : undefined) };
  }

  const readAll = async (data: PanelData) => {
    await data.getRequests(ctx);
    await data.getOffers(ctx);
    await data.getInvoices(ctx);
    await data.getOverview(ctx);
  };

  it("Anfragen werden kurz gehalten; nach Anlegen, Zurückziehen und Annehmen sind Anfragen, Angebote, Rechnungen und Überblick frisch", async () => {
    const { calls, data } = fake();
    await readAll(data);
    await readAll(data);
    expect(calls).toEqual(["getRequests", "getOffers", "getInvoices", "getOverview"]);
    for (const write of [() => data.createRequest(ctx, input()), () => data.withdrawRequest(ctx, "Z-1"), () => data.acceptOffer(ctx, "P-1")]) {
      calls.length = 0;
      await write();
      await readAll(data);
      expect(calls.slice(1)).toEqual(["getRequests", "getOffers", "getInvoices", "getOverview"]);
    }
  });

  it("auch ein gescheitertes Schreiben verwirft die Einträge (der Stand ist dann ungewiss)", async () => {
    const calls: string[] = [];
    const data = withCache({
      async getRequests() {
        calls.push("getRequests");
        return { items: [] };
      },
      async createRequest() {
        throw new CcError("timeout");
      },
    } as unknown as PanelData);
    await data.getRequests(ctx);
    await expect(data.createRequest(ctx, input())).rejects.toMatchObject({ code: "timeout" });
    await data.getRequests(ctx);
    expect(calls).toHaveLength(2);
  });

  it("Stand der Quelle (Beispielmodus): Ändert er sich, gelten die Einträge als veraltet", async () => {
    let revision = "1";
    const { calls, data } = fake(() => revision);
    await data.getRequests(ctx);
    await data.getRequests(ctx);
    expect(calls).toHaveLength(1);
    revision = "2";
    await data.getRequests(ctx);
    await data.getRequests(ctx);
    expect(calls).toHaveLength(2);
  });
});

// ---- Adapter portalV1 --------------------------------------------------------------------------

describe("Adapter portalV1: Anfragen", () => {
  const KEY = "cpk_live_9f8e7d6c5b4a39281706f5e4d3c2b1a0";
  const ctx: Ctx = { key: new Secret(KEY), userId: "panel-user-1" };
  const REQUEST = {
    id: "9f0c1d2e-0000-4000-8000-000000000001",
    ref: "Z-2026-0007",
    projectId: "p1",
    project: "Sajt",
    items: [{ code: "qr-menu", title: "QR jelovnik" }],
    note: "oko 40 stavki",
    files: [{ fileId: "f1", name: "logo.svg" }],
    status: "sent",
    createdAt: "2026-11-23T10:00:00.000Z",
    createdBy: "Ana",
    offerNumber: null,
    invoiceNumber: null,
    gift: false,
    reply: null,
    work: null,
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

  it("GET /requests: Liste durch das Schema, unbekannte Felder fallen weg, der Schlüssel steht nur in der Kopfzeile", async () => {
    cc.on("GET /requests", { status: 200, json: { items: [{ ...REQUEST, internalNote: "geheim" }], total: 1 } });
    const list = await adapter.getRequests(ctx);
    expect(list).toEqual({ items: [REQUEST] });
    expect(cc.calls[0]?.url).toBe("/api/portal/v1/requests");
    expect(cc.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(cc.calls[0]?.url).not.toContain("cpk_");
  });

  it("POST /requests: fester Rumpf, Idempotency-Key, Antwort durch das Schema", async () => {
    cc.on("POST /requests", { status: 201, json: REQUEST });
    const created = await adapter.createRequest(
      ctx,
      { projectId: "p1", items: [{ code: "qr-menu", title: " QR jelovnik " }], note: " oko 40 stavki\r\n", fileIds: ["f1", "f1"] },
      "schluessel-0001",
    );
    expect(created).toEqual(REQUEST);
    const call = cc.calls[0];
    expect(call?.method).toBe("POST");
    expect(call?.url).toBe("/api/portal/v1/requests");
    expect(call?.headers["idempotency-key"]).toBe("schluessel-0001");
    expect(JSON.parse(call?.body ?? "{}")).toEqual({ projectId: "p1", items: [{ code: "qr-menu", title: "QR jelovnik" }], note: "oko 40 stavki", fileIds: ["f1"] });

    // ohne Text und ohne Dateien fehlen beide Felder; ohne Schlüssel erzeugt der Adapter einen
    cc.reset();
    cc.on("POST /requests", { status: 201, json: { ...REQUEST, note: null, files: [] } });
    await adapter.createRequest(ctx, { projectId: "p1", items: [{ code: "qr-menu", title: "QR jelovnik" }] });
    expect(JSON.parse(cc.calls[0]?.body ?? "{}")).toEqual({ projectId: "p1", items: [{ code: "qr-menu", title: "QR jelovnik" }] });
    expect(cc.calls[0]?.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("offensichtlich falsche Eingaben gehen gar nicht erst hinaus", async () => {
    const item = { code: "qr-menu", title: "QR jelovnik" };
    const bad: Array<[RequestInput, string]> = [
      [{ projectId: "p1", items: [] }, "invalid"],
      [{ projectId: "p1", items: Array.from({ length: 9 }, () => item) }, "invalid"],
      [{ projectId: "p1", items: [{ code: "QR", title: "x" }] }, "invalid"],
      [{ projectId: "p1", items: [item], note: "x".repeat(2001) }, "invalid"],
      [{ projectId: "p1", items: [item], fileIds: Array.from({ length: 11 }, (_, i) => `f${i}`) }, "invalid"],
      [{ projectId: "../p1", items: [item] }, "not_found"],
      [{ projectId: "p1", items: [item], fileIds: ["a/b"] }, "not_found"],
    ];
    for (const [value, expected] of bad) expect(await code(() => adapter.createRequest(ctx, value))).toBe(expected);
    expect(cc.calls).toHaveLength(0);
  });

  it("POST /requests/:id/withdraw: feste Adresse, leerer Rumpf; 404 und 409 werden übersetzt", async () => {
    cc.on(`POST /requests/${REQUEST.id}/withdraw`, { status: 200, json: { ...REQUEST, status: "closed" } });
    expect((await adapter.withdrawRequest(ctx, REQUEST.id)).status).toBe("closed");
    expect(cc.calls[0]?.url).toBe(`/api/portal/v1/requests/${REQUEST.id}/withdraw`);
    expect(JSON.parse(cc.calls[0]?.body ?? "null")).toEqual({});
    expect(cc.calls[0]?.headers["idempotency-key"]).toBeTruthy();

    cc.reset();
    cc.on("POST /requests/Z-1/withdraw", { status: 409, json: { error: { code: "conflict", message: "nicht mehr sent" } } });
    expect(await code(() => adapter.withdrawRequest(ctx, "Z-1"))).toBe("conflict");
    expect(await code(() => adapter.withdrawRequest(ctx, "Z-2"))).toBe("not_found");
    const before = cc.calls.length;
    for (const bad of ["", "a/b", "..", "x".repeat(65), "Z 1"]) expect(await code(() => adapter.withdrawRequest(ctx, bad)), bad).toBe("not_found");
    expect(cc.calls).toHaveLength(before);
  });

  it("eine Antwort in falscher Form ist eine Störung – keine halb gefüllte Seite", async () => {
    cc.on("GET /requests", { status: 200, json: { items: [{ ...REQUEST, status: "open" }] } });
    expect(await code(() => adapter.getRequests(ctx))).toBe("bad_response");
    cc.on("GET /requests", { status: 404, json: { error: { code: "not_found", message: "unbekannt" } } });
    expect(await code(() => adapter.getRequests(ctx))).toBe("not_found");
  });
});
