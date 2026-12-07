import util from "node:util";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { login } from "@/server/auth";
import { auditRows } from "@/server/audit";
import { CcError, panelFor, resetPanelData } from "@/server/cc/client";
import { setMockUserStatus } from "@/server/cc/mock/adapter";
import { PortalV1Adapter } from "@/server/cc/portal-v1";
import type { Ctx } from "@/server/cc/panel-data";
import { Secret } from "@/server/crypto";
import { createSession, findSession } from "@/server/session";
import { findUserById } from "@/server/users";
import { startFakeCc, type FakeCc } from "../helpers/fake-cc";
import { META, PASSWORD, registerUser } from "../helpers/users";

const CUSTOMER_KEY = "cpk_live_9f8e7d6c5b4a39281706f5e4d3c2b1a0";
const SERVICE_KEY = "cps_live_0a1b2c3d4e5f60718293a4b5c6d7e8f9";
const ctx: Ctx = { key: new Secret(CUSTOMER_KEY), userId: "panel-user-1" };

let cc: FakeCc;
let adapter: PortalV1Adapter;

const ME = {
  customer: { number: "K-0007", name: "Beispiel d.o.o.", language: "me" },
  user: { id: "u1", name: "Ana", email: "ana@example.com" },
  projects: [{ id: "p1", name: "Sajt", type: "website", domain: "example.com" }],
  features: { websites: true, visitors: true, uptime: true, domains: true, apps: false, invoices: true, reports: true, chat: true, files: true, offers: false, approvals: false, activity: false },
  preferences: { emailNotifications: true, language: "me" },
  key: { name: "Kundenpanel", expiresAt: null },
};

/** Nichts an einem Fehler darf einen Schlüssel verraten – weder Text noch Stapel noch Felder. */
function expectNoSecrets(err: unknown) {
  const everything = [
    String(err),
    err instanceof Error ? (err.stack ?? "") : "",
    JSON.stringify(err, Object.getOwnPropertyNames(err ?? {})),
    util.inspect(err, { depth: 6, showHidden: true }),
  ].join("\n");
  expect(everything).not.toContain(CUSTOMER_KEY);
  expect(everything).not.toContain(SERVICE_KEY);
  expect(everything).not.toContain("cpk_");
  expect(everything).not.toContain("cps_");
}

async function failure(run: () => Promise<unknown>): Promise<CcError> {
  try {
    await run();
  } catch (err) {
    expect(err).toBeInstanceOf(CcError);
    expectNoSecrets(err);
    return err as CcError;
  }
  throw new Error("Fehler erwartet");
}

beforeAll(async () => {
  cc = await startFakeCc();
  adapter = new PortalV1Adapter({ baseUrl: cc.baseUrl, serviceKey: SERVICE_KEY, timeoutMs: 400 });
});
afterEach(() => cc.reset());
afterAll(async () => cc.close());

describe("Adapter portalV1: Aufrufe", () => {
  it("schickt den Kundenschlüssel nur in der Kopfzeile Authorization", async () => {
    cc.on("GET /me", { status: 200, json: ME });
    const me = await adapter.getMe(ctx);
    expect(me.customer.number).toBe("K-0007");
    const call = cc.calls[0];
    expect(call?.headers.authorization).toBe(`Bearer ${CUSTOMER_KEY}`);
    expect(call?.url).toBe("/api/portal/v1/me");
    expect(call?.url).not.toContain("cpk_");
  });

  it("unbekannte Felder werden verworfen, fehlende Schalter gelten als aus", async () => {
    cc.on("GET /me", {
      status: 200,
      json: { ...ME, internalNote: "geheim", features: { websites: true, neu: true }, customer: { ...ME.customer, taxId: "123" } },
    });
    const me = await adapter.getMe(ctx);
    expect(JSON.stringify(me)).not.toContain("geheim");
    expect(JSON.stringify(me)).not.toContain("taxId");
    expect(me.features).toMatchObject({ websites: true, visitors: false, chat: false });
    expect(me.features).not.toHaveProperty("neu");
  });

  it("feste Adressen je Funktion, Angaben geprüft und kodiert", async () => {
    cc.on("GET /uptime", { status: 200, json: { days: 90, monitors: [], incidents: [] } });
    cc.on("GET /visitors", { status: 200, json: { days: 7, sites: [] } });
    cc.on("GET /reports", { status: 200, json: { months: ["2026-11"] } });
    await adapter.getUptime(ctx, 9999);
    await adapter.getVisitors(ctx, 1);
    await adapter.getReports(ctx);
    expect(cc.calls.map((c) => c.url)).toEqual([
      "/api/portal/v1/uptime?days=90",
      "/api/portal/v1/visitors?days=7",
      "/api/portal/v1/reports",
    ]);
  });

  it("gefährliche Angaben erreichen das Control Center gar nicht", async () => {
    for (const siteId of ["today", "../me", "a/b", "x?days=1", ""]) {
      expect((await failure(() => adapter.getVisitorDetail(ctx, siteId))).code).toBe("not_found");
    }
    for (const number of ["../../me", "a/b", "", "x".repeat(200)]) {
      expect((await failure(() => adapter.getInvoicePdf(ctx, number))).code).toBe("not_found");
    }
    expect((await failure(() => adapter.getReport(ctx, "2026-13"))).code).toBe("invalid");
    expect((await failure(() => adapter.getReportPdf(ctx, "../x", "me"))).code).toBe("invalid");
    expect((await failure(() => adapter.getChat(ctx, "1 OR 1=1"))).code).toBe("not_found");
    expect((await failure(() => adapter.downloadFile(ctx, "../me"))).code).toBe("not_found");
    expect(cc.calls).toHaveLength(0);
  });

  it("PDF kommt als Datei zurück", async () => {
    cc.on("GET /invoices/2026-0042/pdf", {
      status: 200,
      headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="racun-2026-0042.pdf"' },
      body: Buffer.from("%PDF-1.4 test"),
    });
    const file = await adapter.getInvoicePdf(ctx, "2026-0042");
    expect(file).toMatchObject({ name: "racun-2026-0042.pdf", mime: "application/pdf" });
    expect(Buffer.from(file.data).toString()).toBe("%PDF-1.4 test");
  });

  it("Einstellungen ändern: PATCH /me/preferences", async () => {
    cc.on("PATCH /me/preferences", { status: 200, json: { emailNotifications: true, language: "de" } });
    expect(await adapter.updatePreferences(ctx, { language: "de" })).toEqual({ emailNotifications: true, language: "de" });
    expect(JSON.parse(cc.calls[0]?.body ?? "{}")).toEqual({ language: "de" });
    expect((await failure(() => adapter.updatePreferences(ctx, {}))).code).toBe("invalid");
  });

  it("Chat: neueste zuerst über before/limit, Neues über after, Senden mit Idempotency-Key", async () => {
    const message = { id: "42", at: "2026-11-15T10:00:00.000Z", from: "customer", authorName: "Ana", text: "Zdravo", attachments: [] };
    cc.on("GET /chat/messages", { status: 200, json: { items: [message], hasMore: false } });
    cc.on("GET /chat/updates", { status: 200, json: { items: [], unread: 2, readUpTo: "41" } });
    cc.on("POST /chat/messages", { status: 201, json: message });
    cc.on("POST /chat/read", { status: 204 });

    expect((await adapter.getChat(ctx, "50", 500)).items[0]?.id).toBe("42");
    expect(await adapter.getChatUpdates(ctx, "41")).toEqual({ items: [], unread: 2, readUpTo: "41" });
    await adapter.getChatUpdates(ctx);
    expect((await adapter.sendChatMessage(ctx, "  Zdravo  ", ["f1"])).text).toBe("Zdravo");
    await adapter.sendChatMessage(ctx, "noch einmal", [], "aktion-1234567890");
    await adapter.markChatRead(ctx, "42");

    const urls = cc.calls.map((c) => `${c.method} ${c.url}`);
    expect(urls).toEqual([
      "GET /api/portal/v1/chat/messages?before=50&limit=100",
      "GET /api/portal/v1/chat/updates?after=41",
      "GET /api/portal/v1/chat/updates",
      "POST /api/portal/v1/chat/messages",
      "POST /api/portal/v1/chat/messages",
      "POST /api/portal/v1/chat/read",
    ]);
    expect(JSON.parse(cc.calls[3]?.body ?? "{}")).toEqual({ text: "Zdravo", fileIds: ["f1"] });
    expect(cc.calls[3]?.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(cc.calls[4]?.headers["idempotency-key"]).toBe("aktion-1234567890");
    expect(cc.calls[5]?.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(cc.calls[5]?.body ?? "{}")).toEqual({ upTo: "42" });
  });

  it("Chat: Text oder Datei, höchstens 10 Dateien, höchstens 4000 Zeichen", async () => {
    expect((await failure(() => adapter.sendChatMessage(ctx, "   "))).fields).toEqual({ text: "required" });
    expect((await failure(() => adapter.sendChatMessage(ctx, "a".repeat(4001)))).fields).toEqual({ text: "too_long" });
    const many = Array.from({ length: 11 }, (_, i) => `f${i}`);
    expect((await failure(() => adapter.sendChatMessage(ctx, "x", many))).fields).toEqual({ fileIds: "too_many" });
    expect(cc.calls).toHaveLength(0);
  });

  it("Dateien: Liste, Hochladen als multipart mit Idempotency-Key, Herunterladen", async () => {
    const file = { id: "f1", name: "logo.png", sizeBytes: 4, mime: "image/png", uploadedAt: "2026-11-15T10:00:00.000Z", uploadedBy: "customer", uploaderName: "Ana", projectId: null, category: "material" };
    cc.on("GET /files", { status: 200, json: { items: [file] } });
    cc.on("POST /files", { status: 201, json: file });
    cc.on("GET /files/f1/download", {
      status: 200,
      headers: { "content-type": "image/png", "content-disposition": 'attachment; filename="logo.png"' },
      body: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    });

    expect((await adapter.getFiles(ctx, "p1")).items).toHaveLength(1);
    const uploaded = await adapter.uploadFile(ctx, { name: "logo.png", mime: "image/png", data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), projectId: "p1", category: "material" });
    expect(uploaded.id).toBe("f1");
    const download = await adapter.downloadFile(ctx, "f1");
    expect(download).toMatchObject({ name: "logo.png", mime: "image/png" });

    expect(cc.calls[0]?.url).toBe("/api/portal/v1/files?projectId=p1");
    const post = cc.calls[1];
    expect(post?.headers["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
    expect(post?.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(post?.body).toContain('name="file"; filename="logo.png"');
    expect(post?.body).toContain('name="projectId"');
    expect(post?.body).toContain('name="category"');
    expect((await failure(() => adapter.uploadFile(ctx, { name: "leer.txt", mime: "text/plain", data: new Uint8Array() }))).code).toBe("invalid");
  });

  it("App-Zahlen, Store-Weg, Bewertungen und Monitor-Art (Abschnitt 13) – so, wie das Control Center sie liefert", async () => {
    cc.on("GET /apps/usage", {
      status: 200,
      json: {
        days: 30,
        apps: [{ appId: "a1", name: "Go", platform: "ios", daily: [{ day: "2026-11-13", downloads: null, activeDevices: null }, { day: "2026-11-14", downloads: 4, activeDevices: null }], extra: 1 }],
      },
    });
    cc.on("GET /apps", {
      status: 200,
      json: {
        items: [
          {
            appId: "a1", projectId: "p1", name: "Go", platform: "ios", version: "1.0", published: false, rating: null, ratingCount: 0, storeUrl: null,
            group: "Go4Y Driver",
            store: { state: "in_review", since: null, version: "1.0", releaseAt: null, liveVersion: null, liveSince: null },
            downloads: null, activeDevices: null,
            latestReviews: [{ rating: 4, title: null, text: "ok", date: "2026-11-14T10:00:00.000Z", version: "1.0", country: "MNE", author: "x", response: "y" }],
          },
        ],
      },
    });
    cc.on("GET /uptime", {
      status: 200,
      json: { days: 30, monitors: [{ id: "m", name: "api.go4y.net", url: "https://api.go4y.net", uptimePercent: 100, avgLatencyMs: 80, daily: [], projectId: "p2", kind: "system" }], incidents: [] },
    });
    cc.on("GET /projects", {
      status: 200,
      json: { items: [{ id: "p1", name: "Go4Y Driver (iOS)", type: "ios_app", domain: null, customerName: "Vozači", liveUrl: null, stage: "development", progressPercent: null, nextStep: null, updatedAt: "2026-11-15T10:00:00.000Z" }] },
    });

    const usage = await adapter.getAppUsage(ctx, 9999);
    expect(cc.calls[0]?.url).toBe("/api/portal/v1/apps/usage?days=180");
    expect(usage.apps[0]?.daily).toEqual([{ day: "2026-11-13", downloads: null, activeDevices: null }, { day: "2026-11-14", downloads: 4, activeDevices: null }]);
    expect(usage.apps[0]).not.toHaveProperty("extra");
    const app = (await adapter.getApps(ctx)).items[0];
    expect(app?.store?.state).toBe("in_review");
    expect(app?.group).toBe("Go4Y Driver");
    expect(app?.latestReviews?.[0]).toEqual({ rating: 4, title: null, text: "ok", date: "2026-11-14T10:00:00.000Z", version: "1.0", country: "MNE" });
    expect((await adapter.getUptime(ctx, 30)).monitors[0]).toMatchObject({ projectId: "p2", kind: "system" });
    expect((await adapter.getProjects(ctx)).items[0]?.customerName).toBe("Vozači");
  });

  it("Angebote: Liste, PDF und Annehmen mit Idempotency-Key – so, wie das Control Center sie liefert", async () => {
    const offer = {
      number: "P-2026-0004", date: "2026-11-25", validUntil: "2026-12-25", status: "sent", totalCents: 25000, currency: "EUR",
      project: "Go4Y", title: "Nova funkcija", acceptedAt: null, acceptedBy: null, requestId: "r1", invoiceNumber: null, gift: false, valueCents: null,
    };
    cc.on("GET /offers", { status: 200, json: { items: [offer] } });
    cc.on("GET /offers/P-2026-0004/pdf", {
      status: 200,
      headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="P-2026-0004.pdf"' },
      body: Buffer.from("%PDF-1.4 ponuda"),
    });
    cc.on("POST /offers/P-2026-0004/accept", { status: 200, json: { ...offer, status: "accepted", acceptedAt: "2026-11-25T19:50:00.000Z", acceptedBy: "Miloš" } });

    expect((await adapter.getOffers(ctx)).items[0]).toMatchObject({ number: "P-2026-0004", status: "sent", requestId: "r1", gift: false, description: null });
    expect(await adapter.getOfferPdf(ctx, "P-2026-0004")).toMatchObject({ name: "P-2026-0004.pdf", mime: "application/pdf" });
    expect(await adapter.acceptOffer(ctx, "P-2026-0004")).toMatchObject({ status: "accepted", acceptedBy: "Miloš", invoiceNumber: null });
    expect(cc.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "GET /api/portal/v1/offers",
      "GET /api/portal/v1/offers/P-2026-0004/pdf",
      "POST /api/portal/v1/offers/P-2026-0004/accept",
    ]);
    expect(JSON.parse(cc.calls[2]?.body ?? "null")).toEqual({});
    expect(cc.calls[2]?.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    // gefährliche Nummer erreicht das Control Center nicht
    expect((await failure(() => adapter.acceptOffer(ctx, "../me"))).code).toBe("not_found");
    expect(cc.calls).toHaveLength(3);
  });

  it("Freigaben und Geschäftszahlen sind im Control Center noch nicht gebaut", async () => {
    for (const run of [
      () => adapter.getApprovals(),
      () => adapter.getActivity(),
      () => adapter.respondApproval(),
    ]) {
      const err = await failure(run);
      expect(err.code).toBe("not_available");
      expect(err.temporary).toBe(true);
    }
    expect(cc.calls).toHaveLength(0);
  });
});

describe("Adapter portalV1: Dienstschlüssel", () => {
  it("Einladung prüfen und einlösen – nur diese Aufrufe tragen cps_…", async () => {
    const token = "T".repeat(43);
    cc.on("POST /invitations/lookup", {
      status: 200,
      json: { customer: { name: "Beispiel d.o.o.", language: "me" }, email: "ana@example.com", name: null, allowEmailChange: false, expiresAt: "2026-11-29T00:00:00.000Z" },
    });
    cc.on("POST /invitations/redeem", {
      status: 201,
      json: { userId: "u1", key: CUSTOMER_KEY, customer: { number: "K-0007", name: "Beispiel d.o.o.", language: "me" } },
    });
    expect((await adapter.lookupInvitation(token)).email).toBe("ana@example.com");
    const redeemed = await adapter.redeemInvitation(token, "ana@example.com", "Ana");
    expect(redeemed).toEqual({ userId: "u1", key: CUSTOMER_KEY, customer: { number: "K-0007", name: "Beispiel d.o.o.", language: "me" } });
    expect(cc.calls.every((c) => c.headers.authorization === `Bearer ${SERVICE_KEY}`)).toBe(true);
    expect(JSON.parse(cc.calls[1]?.body ?? "{}")).toEqual({ token, email: "ana@example.com", name: "Ana" });
  });

  it("Passwort-Mail: POST /users/password-reset-mail mit Benutzer und Link", async () => {
    cc.on("POST /users/password-reset-mail", { status: 204 });
    await adapter.sendPasswordResetMail("u1", "https://portal.apexstackstudio.com/lozinka/nova?t=abc");
    expect(cc.calls[0]?.headers.authorization).toBe(`Bearer ${SERVICE_KEY}`);
    expect(JSON.parse(cc.calls[0]?.body ?? "{}")).toEqual({ userId: "u1", link: "https://portal.apexstackstudio.com/lozinka/nova?t=abc" });

    cc.on("POST /users/password-reset-mail", { status: 502, json: { error: { code: "mail_failed", message: "SMTP" } } });
    expect((await failure(() => adapter.sendPasswordResetMail("u1", "https://portal.apexstackstudio.com/x"))).code).toBe("mail_failed");
    cc.on("POST /users/password-reset-mail", { status: 429, headers: { "retry-after": "1800" }, json: { error: { code: "too_many_requests" } } });
    expect(await failure(() => adapter.sendPasswordResetMail("u1", "https://portal.apexstackstudio.com/x"))).toMatchObject({ code: "rate_limited", retryAfterSeconds: 1800 });
  });

  it("abgelehnter Dienstschlüssel ist eine Störung des Panels – kein „abgemeldet“", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    cc.on("POST /invitations/lookup", { status: 401, json: { error: { code: "unauthorized", message: `falscher Schlüssel ${SERVICE_KEY}` } } });
    const err = await failure(() => adapter.lookupInvitation("T".repeat(43)));
    expect(err.code).toBe("unavailable");
    expect(JSON.stringify(spy.mock.calls)).not.toContain("cps_");
    spy.mockRestore();
  });

  it("ohne Adresse oder Dienstschlüssel: neutrale Störung, kein Aufruf", async () => {
    const noUrl = new PortalV1Adapter({ baseUrl: null, serviceKey: SERVICE_KEY });
    expect((await failure(() => noUrl.getMe(ctx))).code).toBe("unavailable");
    const noKey = new PortalV1Adapter({ baseUrl: cc.baseUrl, serviceKey: null });
    expect((await failure(() => noKey.lookupInvitation("T".repeat(43)))).code).toBe("unavailable");
    expect(cc.calls).toHaveLength(0);
  });
});

describe("Adapter portalV1: Fehlerübersetzung", () => {
  it("401 → unauthorized", async () => {
    cc.on("GET /me", { status: 401, json: { error: { code: "unauthorized", message: `Schlüssel ${CUSTOMER_KEY} gesperrt` } } });
    const err = await failure(() => adapter.getMe(ctx));
    expect(err).toMatchObject({ code: "unauthorized", status: 401, temporary: false });
  });

  it("429 → rate_limited mit Wartezeit, 500 → unavailable: beides vorübergehend", async () => {
    cc.on("GET /me", { status: 429, headers: { "retry-after": "17" }, json: { error: { code: "too_many_requests", message: "langsam" } } });
    expect(await failure(() => adapter.getMe(ctx))).toMatchObject({ code: "rate_limited", retryAfterSeconds: 17, temporary: true });
    cc.on("GET /me", { status: 500, json: { error: { code: "internal", message: `Stacktrace mit ${CUSTOMER_KEY}` } } });
    expect(await failure(() => adapter.getMe(ctx))).toMatchObject({ code: "unavailable", status: 500, temporary: true });
    cc.on("GET /me", { status: 503, body: "<html>Bad Gateway</html>" });
    expect(await failure(() => adapter.getMe(ctx))).toMatchObject({ code: "unavailable", temporary: true });
  });

  it("400 → invalid mit Feldnamen, 404, 409, 413, 415", async () => {
    cc.on("PATCH /me/preferences", { status: 400, json: { error: { code: "validation_failed", message: "x", details: { fields: { language: "unbekannt" } } } } });
    expect(await failure(() => adapter.updatePreferences(ctx, { language: "de" }))).toMatchObject({ code: "invalid", fields: { language: "unbekannt" } });
    cc.on("GET /visitors/abc", { status: 404, json: { error: { code: "not_found" } } });
    expect((await failure(() => adapter.getVisitorDetail(ctx, "abc"))).code).toBe("not_found");
    cc.on("POST /chat/messages", { status: 409, json: { error: { code: "conflict" } } });
    expect((await failure(() => adapter.sendChatMessage(ctx, "x"))).code).toBe("conflict");
    cc.on("POST /files", { status: 413, json: { error: { code: "too_large" } } });
    const upload = { name: "a.pdf", mime: "application/pdf", data: new Uint8Array([1]) };
    expect((await failure(() => adapter.uploadFile(ctx, upload))).code).toBe("too_large");
    cc.on("POST /files", { status: 415, json: { error: { code: "unsupported_type" } } });
    expect((await failure(() => adapter.uploadFile(ctx, upload))).code).toBe("unsupported_type");
  });

  it("Zeitlimit → timeout", async () => {
    cc.on("GET /me", { status: 200, json: ME, delayMs: 1500 });
    expect(await failure(() => adapter.getMe(ctx))).toMatchObject({ code: "timeout", temporary: true });
  });

  it("nicht erreichbar → unavailable", async () => {
    const offline = new PortalV1Adapter({ baseUrl: "http://127.0.0.1:9/api/portal/v1", serviceKey: SERVICE_KEY, timeoutMs: 400 });
    expect((await failure(() => offline.getMe(ctx))).temporary).toBe(true);
  });

  it("Antwort passt nicht zum Aufbau → bad_response (statt halber Daten)", async () => {
    cc.on("GET /me", { status: 200, json: { customer: { number: 7 }, geheim: CUSTOMER_KEY } });
    expect((await failure(() => adapter.getMe(ctx))).code).toBe("bad_response");
    cc.on("GET /projects", { status: 200, body: "kein json" });
    expect((await failure(() => adapter.getProjects(ctx))).code).toBe("bad_response");
    cc.on("GET /projects", { status: 200, json: { items: [{ id: "p", name: "n", type: "website", domain: null, liveUrl: null, stage: "geheimer-neuer-stand", progressPercent: null, nextStep: null, updatedAt: "x" }] } });
    expect((await failure(() => adapter.getProjects(ctx))).code).toBe("bad_response");
  });

  it("Weiterleitungen werden nicht verfolgt (der Schlüssel geht an keine andere Adresse)", async () => {
    cc.on("GET /me", { status: 302, headers: { location: "http://127.0.0.1:9/woanders" } });
    expect((await failure(() => adapter.getMe(ctx))).temporary).toBe(true);
    expect(cc.calls).toHaveLength(1);
  });
});

describe("Gebundene Datenschicht (panelFor): 401 meldet ab, Störungen nicht", () => {
  afterEach(() => resetPanelData());

  it("gesperrter Panel-Benutzer: 401 → alle Sitzungen beendet, Anmeldung abgelehnt", async () => {
    const { user, token, email } = await registerUser();
    const second = createSession(user.id, null);
    const row = findUserById(user.id);
    expect(row).not.toBeNull();
    setMockUserStatus(row?.cc_user_id ?? "", "blocked");

    await expect(panelFor(user).getProjects()).rejects.toMatchObject({ code: "unauthorized" });
    expect(findSession(token)).toBeNull();
    expect(findSession(second.token)).toBeNull();
    expect(auditRows("session_ended_unauthorized").some((r) => r.user_id === user.id)).toBe(true);
    expect(await login({ email, password: PASSWORD }, META)).toEqual({ ok: false, reason: "refused" });

    setMockUserStatus(row?.cc_user_id ?? "", "active");
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(true);
  });

  it("429 und 500: neutrale, vorübergehende Störung – die Sitzung bleibt", async () => {
    const { user, token } = await registerUser();
    for (const [mockCase, code] of [["429", "rate_limited"], ["500", "unavailable"], ["timeout", "timeout"]] as const) {
      process.env.APEX_CC_MOCK_CASE = mockCase;
      const err = await panelFor(user).getProjects().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CcError);
      expect(err).toMatchObject({ code, temporary: true });
      expect(findSession(token)?.user.id).toBe(user.id);
    }
    delete process.env.APEX_CC_MOCK_CASE;
    expect((await panelFor(user).getProjects()).items.length).toBeGreaterThan(0);
  });

  it("401 als schaltbarer Fall meldet ebenfalls ab", async () => {
    const { user, token } = await registerUser();
    process.env.APEX_CC_MOCK_CASE = "401";
    await expect(panelFor(user).getMe()).rejects.toMatchObject({ code: "unauthorized" });
    expect(findSession(token)).toBeNull();
  });

  it("Störung des Control Centers verhindert die Anmeldung nicht", async () => {
    const { email } = await registerUser();
    process.env.APEX_CC_MOCK_CASE = "500";
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(true);
  });

  it("falsches Geheimnis zum Entschlüsseln: Störung, kein Abmelden, kein Schlüssel im Protokoll", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user, token } = await registerUser();
    const saved = process.env.APEX_CC_KEY_SECRET;
    process.env.APEX_CC_KEY_SECRET = Buffer.alloc(32, 7).toString("base64");
    try {
      await expect(panelFor(user).getMe()).rejects.toMatchObject({ code: "unavailable" });
    } finally {
      process.env.APEX_CC_KEY_SECRET = saved;
    }
    expect(findSession(token)).not.toBeNull();
    expect(JSON.stringify(spy.mock.calls)).not.toContain("cpk_");
    spy.mockRestore();
  });
});
