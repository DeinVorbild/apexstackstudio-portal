import { call } from "../helpers/route";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as upload } from "@/app/api/files/route";
import { POST as accept } from "@/app/api/offers/[number]/accept/route";
import { POST as withdraw } from "@/app/api/requests/[id]/withdraw/route";
import { POST as create } from "@/app/api/requests/route";
import { auditRows } from "@/server/audit";
import { panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { confirmMockInvoice, createMockOffer } from "@/server/cc/mock/adapter";
import { registerUser } from "../helpers/users";

/**
 * Anfragen „Dodaci“ über die Route-Handler: anlegen (201, steht in der Liste), ungültige Eingaben
 * (400), fremdes Projekt / fremde Datei / fremde Anfrage (404, Kunde A ↔ B), ohne Sitzung (401),
 * falsche Herkunft (403), zurückziehen (200, dann 409), Annahme des Angebots (noch keine Rechnung),
 * Rechnung nach Leos Bestätigung.
 */

const A_WEB = "a0000000-0000-4000-8000-000000000001";
const A_APP = "a0000000-0000-4000-8000-000000000002";
const A_API = "a0000000-0000-4000-8000-000000000005";
const B_WEB = "a0000000-0000-4000-8000-000000000021";
const C_WEB = "a0000000-0000-4000-8000-000000000031";
const A_FILE = "f0000000-0000-4000-8000-000000000002";
const B_FILE = "f0000000-0000-4000-8000-000000000021";

let a: { token: string; panel: BoundPanelData };
let colleague: { token: string; panel: BoundPanelData };
let b: { token: string; panel: BoundPanelData };
let c: { token: string; panel: BoundPanelData };

beforeAll(async () => {
  const userA = await registerUser("test", { name: "Ana Test" });
  const userK = await registerUser("test", { name: "Kolega Test" });
  const userB = await registerUser("zweiter", { name: "Marko Zweiter" });
  const userC = await registerUser("dritter", { name: "Jelena Treća" });
  a = { token: userA.token, panel: panelFor(userA.user) };
  colleague = { token: userK.token, panel: panelFor(userK.user) };
  b = { token: userB.token, panel: panelFor(userB.user) };
  c = { token: userC.token, panel: panelFor(userC.user) };
});

const fresh = () => panelData().clear();
const post = (token: string | null, json: unknown, extra: Record<string, unknown> = {}) =>
  call(create, "/api/requests", { token, json, ...extra });
const pull = (token: string | null, id: string, extra: Record<string, unknown> = {}) =>
  call(withdraw, `/api/requests/${id}/withdraw`, { token, method: "POST", params: { id }, ...extra });
const ids = async (panel: BoundPanelData) => (await panel.getRequests()).items.map((r) => r.id);

describe("Anfrage anlegen", () => {
  it("201: Stand „sent“, Titel aus dem Katalog in der Sprache des Benutzers – und sofort in der Liste", async () => {
    const before = await ids(a.panel);
    const res = await post(a.token, {
      projectId: A_WEB,
      codes: ["qr-menu", "extra-language", "qr-menu"],
      note: "  Jelovnik na dva jezika.\r\nOko 40 stavki.  ",
      fileIds: [A_FILE],
    });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.json).toMatchObject({
      projectId: A_WEB,
      project: "Web-sajt",
      items: [
        { code: "qr-menu", title: "QR jelovnik" },
        { code: "extra-language", title: "Dodatni jezik" },
      ],
      note: "Jelovnik na dva jezika.\nOko 40 stavki.",
      files: [{ fileId: A_FILE, name: "logo.svg" }],
      status: "sent",
      createdBy: "Ana Test",
      offerNumber: null,
      invoiceNumber: null,
      reply: null,
    });
    expect(Object.keys(res.json).sort()).toEqual(
      ["canMessage", "createdAt", "createdBy", "files", "id", "invoiceNumber", "items", "messages", "note", "offerNumber", "project", "projectId", "reply", "status"].sort(),
    );

    // erscheint in der Liste, an erster Stelle – für den Benutzer und für den Kollegen desselben Kunden
    const list = (await a.panel.getRequests()).items;
    expect(list.map((r) => r.id)).toEqual([res.json.id, ...before]);
    expect(list[0]).toMatchObject({ id: res.json.id, status: "sent", note: "Jelovnik na dva jezika.\nOko 40 stavki." });
    expect(await ids(colleague.panel)).toContain(res.json.id);
    // der andere Kunde sieht sie nicht
    expect(await ids(b.panel)).not.toContain(res.json.id);
    expect(JSON.stringify(await b.panel.getRequests())).not.toContain("Jelovnik na dva jezika");
  });

  it("den Titel setzt der Server – in der Sprache des Benutzers, nie aus der Anfrage des Browsers", async () => {
    const res = await post(b.token, { projectId: B_WEB, codes: ["extra-page"], title: "<b>frei erfunden</b>", items: [{ code: "extra-page", title: "frei erfunden" }] });
    expect(res.status).toBe(201);
    expect(res.json.items).toEqual([{ code: "extra-page", title: "Zusätzliche Unterseite" }]);
    expect(res.json).toMatchObject({ project: "Website", createdBy: "Marko Zweiter", note: null, files: [] });
    expect(res.text).not.toContain("frei erfunden");
  });

  it("der Katalog richtet sich nach der Art des Projekts: Website, App, unbekannt = alles", async () => {
    // App-Eintrag für ein Website-Projekt und umgekehrt: abgelehnt
    expect((await post(a.token, { projectId: A_WEB, codes: ["app-language"] })).json.error).toEqual({ code: "invalid", fields: { items: "unknown" } });
    expect((await post(a.token, { projectId: A_APP, codes: ["qr-menu"] })).json.error).toEqual({ code: "invalid", fields: { items: "unknown" } });
    // passend: geht; „Nešto drugo“ geht überall
    expect((await post(a.token, { projectId: A_APP, codes: ["app-language", "other"], note: "Engleski, i još nešto." })).status).toBe(201);
    // Projekt anderer Art (Server): alles wählbar
    const any = await post(a.token, { projectId: A_API, codes: ["app-language", "extra-page"] });
    expect(any.status).toBe(201);
    expect(any.json.project).toBe("Server za aplikacije");
  });

  it("ungültige Eingaben: 400 mit dem Feld – nichts wird angelegt", async () => {
    const before = await ids(a.panel);
    const many = ["extra-language", "extra-page", "contact-form", "qr-menu", "editor", "copywriting", "google-profile", "logo-pack", "qr-poster"];
    const bad: Array<[unknown, Record<string, string> | undefined]> = [
      [{ projectId: A_WEB }, { items: "unknown" }],
      [{ projectId: A_WEB, codes: [] }, { items: "required" }],
      [{ projectId: A_WEB, codes: "qr-menu" }, { items: "unknown" }],
      [{ projectId: A_WEB, codes: ["gibt-es-nicht"] }, { items: "unknown" }],
      [{ projectId: A_WEB, codes: ["qr-menu", 7] }, { items: "unknown" }],
      [{ projectId: A_WEB, codes: [{ code: "qr-menu" }] }, { items: "unknown" }],
      [{ projectId: A_WEB, codes: many }, { items: "too_many" }],
      // Beschreibung ist Pflicht bei „Nešto drugo“ und bei einer „Izmjena“ …
      [{ projectId: A_WEB, codes: ["other"] }, { note: "required" }],
      [{ projectId: A_WEB, codes: ["qr-menu", "site-change"], note: "   \n " }, { note: "required" }],
      [{ projectId: A_APP, codes: ["app-change"] }, { note: "required" }],
      [{ projectId: A_APP, codes: ["app-feature"], note: null }, { note: "required" }],
      // … und nie länger als 2000 Zeichen
      [{ projectId: A_WEB, codes: ["qr-menu"], note: "x".repeat(2001) }, { note: "too_long" }],
      [{ projectId: A_WEB, codes: ["qr-menu"], note: 7 }, { note: "format" }],
      [{ projectId: A_WEB, codes: ["qr-menu"], fileIds: "datei" }, { fileIds: "format" }],
      [{ projectId: A_WEB, codes: ["qr-menu"], fileIds: ["a/b"] }, { fileIds: "format" }],
      [{ projectId: A_WEB, codes: ["qr-menu"], fileIds: Array.from({ length: 11 }, (_, i) => `datei-${i}`) }, { fileIds: "too_many" }],
      [{ codes: ["qr-menu"] }, { projectId: "format" }],
      [{ projectId: "../x", codes: ["qr-menu"] }, { projectId: "format" }],
      [{ projectId: 7, codes: ["qr-menu"] }, { projectId: "format" }],
      [["qr-menu"], undefined],
    ];
    for (const [json, fields] of bad) {
      const res = await post(a.token, json);
      expect(res.status, JSON.stringify(json).slice(0, 80)).toBe(400);
      expect(res.json.error, JSON.stringify(json).slice(0, 80)).toEqual(fields ? { code: "invalid", fields } : { code: "invalid" });
    }
    // kein JSON, falscher Typ, zu großer Rumpf, verformter Idempotency-Key
    expect((await call(create, "/api/requests", { token: a.token, body: "projectId=x", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(400);
    expect((await call(create, "/api/requests", { token: a.token, body: "{kaputt", headers: { "content-type": "application/json" } })).status).toBe(400);
    expect((await post(a.token, { projectId: A_WEB, codes: ["qr-menu"], note: "x".repeat(40_000) })).status).toBe(400);
    expect((await post(a.token, { projectId: A_WEB, codes: ["qr-menu"] }, { headers: { "idempotency-key": "zu kurz" } })).json.error).toEqual({ code: "invalid", fields: { idempotencyKey: "format" } });
    fresh();
    expect(await ids(a.panel)).toEqual(before);
  });

  it("die Grenzen selbst gehen: 8 Einträge, 2000 Zeichen, 10 Dateien", async () => {
    const eight = ["extra-language", "extra-page", "contact-form", "qr-menu", "editor", "copywriting", "google-profile", "logo-pack"];
    const fileIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const form = new FormData();
      form.append("file", new File([`Datei ${i}`], `prilog-${i}.txt`, { type: "text/plain" }));
      form.append("projectId", A_WEB);
      form.append("category", "material");
      const up = await call(upload, "/api/files", { token: a.token, body: form });
      expect(up.status).toBe(201);
      fileIds.push(up.json.id);
    }
    const res = await post(a.token, { projectId: A_WEB, codes: eight, note: "x".repeat(2000), fileIds });
    expect(res.status).toBe(201);
    expect(res.json.items).toHaveLength(8);
    expect(res.json.note).toHaveLength(2000);
    expect(res.json.files.map((f: { fileId: string }) => f.fileId)).toEqual(fileIds);
    // die Anhänge gehören zum Projekt und sind „material“
    const stored = (await a.panel.getFiles(A_WEB)).items.filter((f) => fileIds.includes(f.id));
    expect(stored).toHaveLength(10);
    expect(stored.every((f) => f.category === "material" && f.uploadedBy === "customer")).toBe(true);
  });

  it("fremdes Projekt, fremde Datei, unbekannte Datei: 404 – in beide Richtungen, ohne Wirkung", async () => {
    const beforeA = await ids(a.panel);
    const beforeB = await ids(b.panel);
    const foreign: Array<[string, unknown]> = [
      [a.token, { projectId: B_WEB, codes: ["extra-page"] }],
      [b.token, { projectId: A_WEB, codes: ["extra-page"] }],
      [a.token, { projectId: "a0000000-0000-4000-8000-000000000099", codes: ["extra-page"] }],
      [a.token, { projectId: A_WEB, codes: ["extra-page"], fileIds: [B_FILE] }],
      [b.token, { projectId: B_WEB, codes: ["extra-page"], fileIds: [A_FILE] }],
      [a.token, { projectId: A_WEB, codes: ["extra-page"], fileIds: [A_FILE, "f0000000-0000-4000-8000-000000000099"] }],
    ];
    for (const [token, json] of foreign) {
      const res = await post(token, json);
      expect(res.status, JSON.stringify(json)).toBe(404);
      expect(res.json).toEqual({ error: { code: "not_found" } });
    }
    fresh();
    expect(await ids(a.panel)).toEqual(beforeA);
    expect(await ids(b.panel)).toEqual(beforeB);
  });

  it("ohne Sitzung 401, von fremder Seite 403, ohne den Bereich 404 – nichts wird angelegt", async () => {
    const before = await ids(a.panel);
    const body = { projectId: A_WEB, codes: ["extra-page"] };
    expect((await post(null, body)).status).toBe(401);
    expect((await post("A".repeat(43), body)).status).toBe(401);
    const rejected = auditRows("origin_rejected").length;
    for (const origin of ["https://evil.example", "null", null]) {
      const res = await post(a.token, body, { origin });
      expect(res.status, String(origin)).toBe(403);
      expect(res.json).toEqual({ error: { code: "forbidden" } });
    }
    expect((await post(a.token, body, { secFetchSite: "cross-site" })).status).toBe(403);
    expect(auditRows("origin_rejected").length).toBe(rejected + 4);
    // Kunde C hat den Bereich nicht: die Adresse gibt es für ihn nicht
    expect((await c.panel.getMe()).features.requests).toBe(false);
    expect((await post(c.token, { projectId: C_WEB, codes: ["extra-page"] })).status).toBe(404);
    expect((await pull(c.token, "Z-1004")).status).toBe(404);
    fresh();
    expect(await ids(a.panel)).toEqual(before);
    expect(await ids(c.panel)).toEqual([]);
  });

  it("doppelter Klick: derselbe Idempotency-Key legt nur eine Anfrage an", async () => {
    const before = (await ids(a.panel)).length;
    const headers = { "idempotency-key": "8f14e45f-ceea-467f-a9f0-000000000001" };
    const body = { projectId: A_WEB, codes: ["copywriting"], note: "Tekst za početnu." };
    const [first, second] = await Promise.all([post(a.token, body, { headers }), post(a.token, body, { headers })]);
    const third = await post(a.token, body, { headers });
    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    expect(second.json.id).toBe(first.json.id);
    expect(third.json).toEqual(first.json);
    expect(await ids(a.panel)).toHaveLength(before + 1);
    // ohne Schlüssel ist jeder Aufruf eine eigene Anfrage
    await post(a.token, body);
    await post(a.token, body);
    expect(await ids(a.panel)).toHaveLength(before + 3);
  });
});

describe("Anfrage zurückziehen", () => {
  it("200 im Stand „closed“ – danach 409, auch für den Kollegen", async () => {
    const mine = await post(a.token, { projectId: A_WEB, codes: ["logo-pack"] });
    const id: string = mine.json.id;
    const res = await pull(a.token, id);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id, status: "closed", offerNumber: null, invoiceNumber: null });
    expect((await a.panel.getRequests()).items.find((r) => r.id === id)?.status).toBe("closed");

    const again = await pull(a.token, id);
    expect(again.status).toBe(409);
    expect(again.json).toEqual({ error: { code: "conflict" } });
    expect((await pull(colleague.token, id)).status).toBe(409);
  });

  it("409 in jedem Stand außer „sent“: Angebot liegt vor, angenommen (mit und ohne Rechnung), abgelehnt", async () => {
    expect((await pull(a.token, "Z-1003")).status).toBe(409);
    expect((await pull(a.token, "Z-1005")).status).toBe(409);
    expect((await pull(a.token, "Z-1002")).status).toBe(409);
    expect((await pull(a.token, "Z-1001")).status).toBe(409);
    fresh();
    expect((await a.panel.getRequests()).items.filter((r) => ["Z-1003", "Z-1005", "Z-1002", "Z-1001"].includes(r.id)).map((r) => r.status)).toEqual(["offered", "accepted", "accepted", "declined"]);
  });

  it("fremde, unbekannte und verformte Kennungen: 404; ohne Sitzung 401; von fremder Seite 403 – nichts ändert sich", async () => {
    expect((await pull(b.token, "Z-1004")).status).toBe(404);
    expect((await pull(a.token, "Z-2001")).status).toBe(404);
    expect((await pull(a.token, "Z-0000")).status).toBe(404);
    for (const bad of ["..", "../withdraw", "a/b", "Z 1004", "x".repeat(65), "%2e%2e", "", "Z-1004?x=1"]) {
      const res = await pull(a.token, bad);
      expect(res.status, bad).toBe(404);
      expect(res.json).toEqual({ error: { code: "not_found" } });
    }
    expect((await pull(null, "Z-1004")).status).toBe(401);
    expect((await pull(a.token, "Z-1004", { origin: "https://evil.example" })).status).toBe(403);
    expect((await pull(a.token, "Z-1004", { origin: null })).status).toBe(403);
    fresh();
    expect((await a.panel.getRequests()).items.find((r) => r.id === "Z-1004")?.status).toBe("sent");
    expect((await b.panel.getRequests()).items.find((r) => r.id === "Z-2001")?.status).toBe("sent");
    // die eigene geht – für A und für B
    expect((await pull(b.token, "Z-2001")).status).toBe(200);
    expect((await pull(a.token, "Z-1004")).json).toMatchObject({ id: "Z-1004", status: "closed" });
  });
});

describe("Angebot zur Anfrage annehmen", () => {
  const take = (token: string | null, number: string) =>
    call(accept, `/api/offers/${number}/accept`, { token, method: "POST", params: { number } });

  it("Annahme: keine Rechnung – die Antwort nennt keine, die Liste der Rechnungen bleibt, Anfrage und Angebot sind angenommen", async () => {
    const mine = await post(a.token, { projectId: A_WEB, codes: ["google-profile"] });
    const id: string = mine.json.id;
    const { offer } = createMockOffer(id, 14_900);
    expect((await a.panel.getRequests()).items.find((r) => r.id === id)).toMatchObject({ status: "offered", offerNumber: offer.number });

    // der andere Kunde kann es nicht annehmen
    expect((await take(b.token, offer.number)).status).toBe(404);

    const invoicesBefore = (await a.panel.getInvoices()).items.map((i) => i.number);
    const res = await take(a.token, offer.number);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ number: offer.number, status: "accepted", acceptedBy: "Ana Test", invoiceNumber: null });
    expect(Object.keys(res.json).sort()).toEqual(["acceptedAt", "acceptedBy", "invoiceNumber", "number", "status"]);

    expect((await a.panel.getInvoices()).items.map((i) => i.number)).toEqual(invoicesBefore);
    expect((await a.panel.getRequests()).items.find((r) => r.id === id)).toMatchObject({ status: "accepted", offerNumber: offer.number, invoiceNumber: null });
    expect((await a.panel.getOffers()).items.find((o) => o.number === offer.number)).toMatchObject({ status: "accepted", invoiceNumber: null, requestId: id });

    // einmalig: ein zweiter Versuch ändert nichts; zurückziehen geht nicht mehr
    expect((await take(a.token, offer.number)).status).toBe(409);
    expect((await take(colleague.token, offer.number)).status).toBe(409);
    expect((await pull(a.token, id)).status).toBe(409);
    expect((await a.panel.getInvoices()).items.map((i) => i.number)).toEqual(invoicesBefore);

    // Leo bestätigt die Rechnung im Control Center: jetzt steht sie in der Liste – ohne dass das Panel etwas tun muss
    const { invoice } = confirmMockInvoice(id);
    const invoices = (await a.panel.getInvoices()).items;
    expect(invoices.map((i) => i.number)).toEqual([invoice.number, ...invoicesBefore]);
    expect(invoices[0]).toMatchObject({ status: "open", totalCents: 14_900, paidCents: 0, project: "Web-sajt" });
    expect((await a.panel.getRequests()).items.find((r) => r.id === id)).toMatchObject({ status: "accepted", offerNumber: offer.number, invoiceNumber: invoice.number });
    expect((await a.panel.getOffers()).items.find((o) => o.number === offer.number)).toMatchObject({ status: "accepted", invoiceNumber: invoice.number, requestId: id });
    // der Kollege desselben Kunden sieht die Rechnung, der andere Kunde nicht
    expect((await colleague.panel.getInvoices()).items.map((i) => i.number)).toContain(invoice.number);
    expect((await b.panel.getInvoices()).items.map((i) => i.number)).not.toContain(invoice.number);
    // und noch immer: einmalig
    expect((await take(a.token, offer.number)).status).toBe(409);
    expect((await a.panel.getInvoices()).items).toHaveLength(invoices.length);
  });

  it("nennt das Control Center die Rechnung doch schon bei der Annahme („automatisch“), reicht die Route die Nummer weiter", async () => {
    const mine = await post(a.token, { projectId: A_WEB, codes: ["logo-pack"] });
    const { offer } = createMockOffer(mine.json.id, 14_900);
    process.env.APEX_CC_MOCK_CASE = "auto_invoice";
    const res = await take(a.token, offer.number);
    delete process.env.APEX_CC_MOCK_CASE;
    expect(res.status).toBe(200);
    expect(res.json.invoiceNumber).toMatch(/^\d{4}-\d+$/);
    fresh();
    expect((await a.panel.getInvoices()).items.map((i) => i.number)).toContain(res.json.invoiceNumber);
    expect((await a.panel.getRequests()).items.find((r) => r.id === mine.json.id)).toMatchObject({ status: "accepted", invoiceNumber: res.json.invoiceNumber });
  });

  it("ein Kunde ohne eigene Angebote bekommt den Bereich mit dem ersten Angebot zu seiner Anfrage", async () => {
    expect((await b.panel.getMe()).features.offers).toBe(false);
    const mine = await post(b.token, { projectId: B_WEB, codes: ["contact-form"] });
    const { offer } = createMockOffer(mine.json.id, 12_000);
    expect((await b.panel.getMe()).features.offers).toBe(true);
    const invoicesBefore = (await b.panel.getInvoices()).items.map((i) => i.number);
    const res = await take(b.token, offer.number);
    expect(res.status).toBe(200);
    expect(res.json.invoiceNumber).toBeNull();
    expect((await b.panel.getInvoices()).items.map((i) => i.number)).toEqual(invoicesBefore);
    const { invoice } = confirmMockInvoice(mine.json.id);
    expect((await b.panel.getInvoices()).items.map((i) => i.number)).toEqual([invoice.number, ...invoicesBefore]);
    expect((await a.panel.getInvoices()).items.map((i) => i.number)).not.toContain(invoice.number);
  });
});
