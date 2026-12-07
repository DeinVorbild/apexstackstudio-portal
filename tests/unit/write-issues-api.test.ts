import { call } from "../helpers/route";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as upload } from "@/app/api/files/route";
import { POST as reopen } from "@/app/api/issues/[id]/reopen/route";
import { POST as create } from "@/app/api/issues/route";
import { auditRows } from "@/server/audit";
import { panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { mockIssueReopenComments, setMockIssueStatus } from "@/server/cc/mock/adapter";
import { registerUser } from "../helpers/users";

/**
 * Fehlermeldungen „Prijava greške“ über die Route-Handler: melden (201, steht in der Liste),
 * ungültige Eingaben (400), fremdes Projekt / fremde Datei / fremde Meldung (404, Kunde A ↔ B),
 * ohne Sitzung (401), falsche Herkunft (403), wieder öffnen (200; 409 außer aus „behoben“ oder
 * „kein Fehler“).
 */

const A_WEB = "a0000000-0000-4000-8000-000000000001";
const A_APP = "a0000000-0000-4000-8000-000000000002";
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
const ok = { projectId: A_WEB, title: "Dugme ne radi", description: "Klik na dugme ne radi ništa. Trebalo bi da otvori formu.", severity: "annoying" };
const post = (token: string | null, json: unknown, extra: Record<string, unknown> = {}) =>
  call(create, "/api/issues", { token, json, ...extra });
const again = (token: string | null, id: string, json: unknown = { comment: "I dalje ne radi." }, extra: Record<string, unknown> = {}) =>
  call(reopen, `/api/issues/${id}/reopen`, { token, json, params: { id }, ...extra });
const ids = async (panel: BoundPanelData) => (await panel.getIssues()).items.map((i) => i.id);

describe("Fehler melden", () => {
  it("201: Stand „reported“ – und sofort in der Liste, nur bei diesem Kunden", async () => {
    const before = await ids(a.panel);
    const res = await post(a.token, {
      projectId: A_APP,
      title: "  Korpa   se ne otvara ",
      description: "  Kad otvorim korpu, aplikacija se zatvori.\r\nTrebalo bi da vidim stavke.  ",
      where: "  Ekran „Korpa“ ",
      severity: "blocking",
      fileIds: [A_FILE],
    });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.json).toMatchObject({
      projectId: A_APP,
      project: "Mobilna aplikacija",
      title: "Korpa se ne otvara",
      description: "Kad otvorim korpu, aplikacija se zatvori.\nTrebalo bi da vidim stavke.",
      where: "Ekran „Korpa“",
      severity: "blocking",
      files: [{ fileId: A_FILE, name: "logo.svg" }],
      status: "reported",
      createdBy: "Ana Test",
      resolvedAt: null,
      reply: null,
    });
    expect(res.json.updatedAt).toBe(res.json.createdAt);
    expect(Object.keys(res.json).sort()).toEqual(
      ["canMessage", "createdAt", "createdBy", "description", "files", "id", "messages", "project", "projectId", "reply", "resolvedAt", "severity", "status", "title", "updatedAt", "where"].sort(),
    );
    // keine Rede von Angebot, Rechnung oder Kosten
    expect(res.text).not.toMatch(/offer|invoice|cents|price/i);

    // erscheint in der Liste, an erster Stelle – für den Benutzer und für den Kollegen desselben Kunden
    expect(await ids(a.panel)).toEqual([res.json.id, ...before]);
    expect(await ids(colleague.panel)).toContain(res.json.id);
    expect(await ids(b.panel)).not.toContain(res.json.id);
    expect(JSON.stringify(await b.panel.getIssues())).not.toContain("Korpa se ne otvara");
  });

  it("ohne Ort und ohne Dateien: null und leere Liste; Text bleibt Text", async () => {
    const res = await post(b.token, { projectId: B_WEB, title: "<b>Menü</b> geht nicht", description: "Das Menü <script>alert(1)</script> öffnet sich nicht.", severity: "minor", where: null });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ title: "<b>Menü</b> geht nicht", where: null, files: [], severity: "minor", createdBy: "Marko Zweiter", project: "Website" });
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("ungültige Eingaben: 400 mit dem Feld – nichts wird angelegt", async () => {
    const before = await ids(a.panel);
    const bad: Array<[unknown, Record<string, string> | undefined]> = [
      [{ ...ok, title: undefined }, { title: "too_short" }],
      [{ ...ok, title: "ab" }, { title: "too_short" }],
      [{ ...ok, title: "  \n " }, { title: "too_short" }],
      [{ ...ok, title: 7 }, { title: "too_short" }],
      [{ ...ok, title: "x".repeat(121) }, { title: "too_long" }],
      [{ ...ok, description: undefined }, { description: "too_short" }],
      [{ ...ok, description: "zu kurz" }, { description: "too_short" }],
      [{ ...ok, description: "x".repeat(4001) }, { description: "too_long" }],
      [{ ...ok, where: "x".repeat(301) }, { where: "too_long" }],
      [{ ...ok, where: 7 }, { where: "format" }],
      [{ ...ok, severity: undefined }, { severity: "unknown" }],
      [{ ...ok, severity: "critical" }, { severity: "unknown" }],
      [{ ...ok, severity: ["minor"] }, { severity: "unknown" }],
      [{ ...ok, fileIds: "datei" }, { fileIds: "format" }],
      [{ ...ok, fileIds: ["a/b"] }, { fileIds: "format" }],
      [{ ...ok, fileIds: Array.from({ length: 11 }, (_, i) => `datei-${i}`) }, { fileIds: "too_many" }],
      [{ ...ok, projectId: undefined }, { projectId: "format" }],
      [{ ...ok, projectId: "../x" }, { projectId: "format" }],
      [[ok], undefined],
    ];
    for (const [json, fields] of bad) {
      const res = await post(a.token, json);
      expect(res.status, JSON.stringify(json).slice(0, 90)).toBe(400);
      expect(res.json.error, JSON.stringify(json).slice(0, 90)).toEqual(fields ? { code: "invalid", fields } : { code: "invalid" });
    }
    expect((await call(create, "/api/issues", { token: a.token, body: "title=x", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(400);
    expect((await call(create, "/api/issues", { token: a.token, body: "{kaputt", headers: { "content-type": "application/json" } })).status).toBe(400);
    expect((await post(a.token, { ...ok, description: "x".repeat(40_000) })).status).toBe(400);
    expect((await post(a.token, ok, { headers: { "idempotency-key": "zu kurz" } })).json.error).toEqual({ code: "invalid", fields: { idempotencyKey: "format" } });
    fresh();
    expect(await ids(a.panel)).toEqual(before);
  });

  it("die Grenzen selbst gehen: Titel 3 und 120, Beschreibung 10 und 4000, Ort 300, 10 Dateien", async () => {
    const fileIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const form = new FormData();
      form.append("file", new File([`Bild ${i}`], `snimak-${i}.txt`, { type: "text/plain" }));
      form.append("projectId", A_WEB);
      const up = await call(upload, "/api/files", { token: a.token, body: form });
      expect(up.status).toBe(201);
      fileIds.push(up.json.id);
    }
    const res = await post(a.token, { ...ok, title: "x".repeat(120), description: "y".repeat(4000), where: "z".repeat(300), fileIds });
    expect(res.status).toBe(201);
    expect(res.json.files.map((f: { fileId: string }) => f.fileId)).toEqual(fileIds);
    expect((await post(a.token, { ...ok, title: "abc", description: "0123456789" })).status).toBe(201);
  });

  it("fremdes Projekt, fremde Datei, unbekannte Datei: 404 – in beide Richtungen, ohne Wirkung", async () => {
    const beforeA = await ids(a.panel);
    const beforeB = await ids(b.panel);
    const foreign: Array<[string, unknown]> = [
      [a.token, { ...ok, projectId: B_WEB }],
      [b.token, { ...ok, projectId: A_WEB }],
      [a.token, { ...ok, projectId: "a0000000-0000-4000-8000-000000000099" }],
      [a.token, { ...ok, fileIds: [B_FILE] }],
      [b.token, { ...ok, projectId: B_WEB, fileIds: [A_FILE] }],
      [a.token, { ...ok, fileIds: [A_FILE, "f0000000-0000-4000-8000-000000000099"] }],
    ];
    for (const [token, json] of foreign) {
      const res = await post(token, json);
      expect(res.status, JSON.stringify(json).slice(0, 90)).toBe(404);
      expect(res.json).toEqual({ error: { code: "not_found" } });
    }
    fresh();
    expect(await ids(a.panel)).toEqual(beforeA);
    expect(await ids(b.panel)).toEqual(beforeB);
  });

  it("ohne Sitzung 401, von fremder Seite 403, ohne den Bereich 404 – nichts wird angelegt", async () => {
    const before = await ids(a.panel);
    expect((await post(null, ok)).status).toBe(401);
    expect((await post("A".repeat(43), ok)).status).toBe(401);
    const rejected = auditRows("origin_rejected").length;
    for (const origin of ["https://evil.example", "null", null]) {
      const res = await post(a.token, ok, { origin });
      expect(res.status, String(origin)).toBe(403);
      expect(res.json).toEqual({ error: { code: "forbidden" } });
    }
    expect(auditRows("origin_rejected").length).toBe(rejected + 3);
    // Kunde C hat den Bereich nicht: die Adressen gibt es für ihn nicht
    expect((await c.panel.getMe()).features.issues).toBe(false);
    expect((await post(c.token, { ...ok, projectId: C_WEB })).status).toBe(404);
    expect((await again(c.token, "G-1002")).status).toBe(404);
    fresh();
    expect(await ids(a.panel)).toEqual(before);
    expect(await ids(c.panel)).toEqual([]);
  });

  it("doppelter Klick: derselbe Idempotency-Key legt nur eine Meldung an", async () => {
    const before = (await ids(a.panel)).length;
    const headers = { "idempotency-key": "8f14e45f-ceea-467f-a9f0-000000000002" };
    const [first, second] = await Promise.all([post(a.token, ok, { headers }), post(a.token, ok, { headers })]);
    const third = await post(a.token, ok, { headers });
    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    expect(second.json.id).toBe(first.json.id);
    expect(third.json).toEqual(first.json);
    expect(await ids(a.panel)).toHaveLength(before + 1);
  });
});

describe("„Još ne radi“: Meldung wieder öffnen", () => {
  it("aus „behoben“: 200 im Stand „reported“, ohne die alte Antwort – der Kommentar geht an ApexStack; danach 409", async () => {
    const res = await again(a.token, "G-1002", { comment: "  Galerija je i dalje spora.\r\nNa telefonu.  " });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: "G-1002", status: "reported", resolvedAt: null, reply: null, title: "Galerija se sporo učitava" });
    expect(Date.parse(res.json.updatedAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(mockIssueReopenComments("G-1002")).toEqual([expect.objectContaining({ by: "Ana Test", comment: "Galerija je i dalje spora.\nNa telefonu." })]);
    expect((await a.panel.getIssues()).items.find((i) => i.id === "G-1002")).toMatchObject({ status: "reported", reply: null });
    expect((await a.panel.getOverview()).issues).toEqual({ openCount: (await a.panel.getIssues()).items.filter((i) => i.status === "reported" || i.status === "in_progress").length });

    const second = await again(a.token, "G-1002");
    expect(second.status).toBe(409);
    expect(second.json).toEqual({ error: { code: "conflict" } });
    expect((await again(colleague.token, "G-1002")).status).toBe(409);
  });

  it("aus „kein Fehler“: 200; aus „gemeldet“ und „in Arbeit“: 409", async () => {
    expect((await again(a.token, "G-1004")).status).toBe(409);
    expect((await again(a.token, "G-1003")).status).toBe(409);
    const res = await again(a.token, "G-1001", { comment: "Radno vrijeme je i dalje pogrešno." });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: "G-1001", status: "reported", reply: null });
    fresh();
    expect((await a.panel.getIssues()).items.filter((i) => ["G-1004", "G-1003"].includes(i.id)).map((i) => i.status)).toEqual(["reported", "in_progress"]);
  });

  it("der Kommentar ist Pflicht: 5 bis 1000 Zeichen", async () => {
    setMockIssueStatus("G-1004", "resolved", "Popravljeno.");
    const bad: Array<[unknown, Record<string, string> | undefined]> = [
      [{}, { comment: "too_short" }],
      [{ comment: "" }, { comment: "too_short" }],
      [{ comment: "  ne \n" }, { comment: "too_short" }],
      [{ comment: 7 }, { comment: "too_short" }],
      [{ comment: "x".repeat(1001) }, { comment: "too_long" }],
      [["i dalje ne radi"], undefined],
    ];
    for (const [json, fields] of bad) {
      const res = await again(a.token, "G-1004", json);
      expect(res.status, JSON.stringify(json).slice(0, 60)).toBe(400);
      expect(res.json.error).toEqual(fields ? { code: "invalid", fields } : { code: "invalid" });
    }
    fresh();
    expect((await a.panel.getIssues()).items.find((i) => i.id === "G-1004")).toMatchObject({ status: "resolved", reply: "Popravljeno." });
    // die Grenzen selbst gehen
    expect((await again(a.token, "G-1004", { comment: "x".repeat(1000) })).status).toBe(200);
    setMockIssueStatus("G-1004", "rejected", "Nije greška.");
    expect((await again(a.token, "G-1004", { comment: "12345" })).status).toBe(200);
  });

  it("fremde, unbekannte und verformte Kennungen: 404; ohne Sitzung 401; von fremder Seite 403 – nichts ändert sich", async () => {
    setMockIssueStatus("G-2001", "resolved", "Behoben.");
    setMockIssueStatus("G-1003", "resolved", "Popravljeno.");
    expect((await again(a.token, "G-2001")).status).toBe(404);
    expect((await again(b.token, "G-1003")).status).toBe(404);
    expect((await again(a.token, "G-0000")).status).toBe(404);
    for (const bad of ["..", "../reopen", "a/b", "G 1003", "x".repeat(65), "%2e%2e", "", "G-1003?x=1"]) {
      const res = await again(a.token, bad);
      expect(res.status, bad).toBe(404);
      expect(res.json).toEqual({ error: { code: "not_found" } });
    }
    expect((await again(null, "G-1003")).status).toBe(401);
    expect((await again(a.token, "G-1003", { comment: "I dalje ne radi." }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await again(a.token, "G-1003", { comment: "I dalje ne radi." }, { origin: null })).status).toBe(403);
    fresh();
    expect((await a.panel.getIssues()).items.find((i) => i.id === "G-1003")).toMatchObject({ status: "resolved", reply: "Popravljeno." });
    expect((await b.panel.getIssues()).items.find((i) => i.id === "G-2001")).toMatchObject({ status: "resolved", reply: "Behoben." });
    expect(mockIssueReopenComments("G-2001")).toEqual([]);
    // die eigene geht – für A und für B
    expect((await again(b.token, "G-2001", { comment: "Geht am Handy noch nicht." })).json).toMatchObject({ id: "G-2001", status: "reported" });
    expect((await again(a.token, "G-1003")).json).toMatchObject({ id: "G-1003", status: "reported" });
  });
});
