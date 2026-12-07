import { call } from "../helpers/route";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as respond } from "@/app/api/approvals/[id]/respond/route";
import { GET as invoicePdf } from "@/app/api/invoices/[number]/pdf/route";
import { POST as accept } from "@/app/api/offers/[number]/accept/route";
import { GET as offerPdf } from "@/app/api/offers/[number]/pdf/route";
import { auditRows } from "@/server/audit";
import { panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { registerUser } from "../helpers/users";

/**
 * Angebote, Rechnungen und Freigaben über die Route-Handler: annehmen (inkl. 409), PDF als Anhang,
 * Freigabe mit Pflichtkommentar, Rechtetrennung auch bei erratenen Nummern, Herkunftsprüfung.
 */

const OFFER = "P-2026-0012";
const INVOICE_A = "2026-0042";
const INVOICE_B = "2026-0038";
const APPROVAL = "90000000-0000-4000-8000-000000000001";

let a: { token: string; id: string; panel: BoundPanelData };
let colleague: { token: string };
let b: { token: string; id: string; panel: BoundPanelData };

beforeAll(async () => {
  const userA = await registerUser("test", { name: "Ana Test" });
  const userC = await registerUser("test", { name: "Kolega Test" });
  const userB = await registerUser("zweiter", { name: "Marko Zweiter" });
  a = { token: userA.token, id: userA.user.id, panel: panelFor(userA.user) };
  colleague = { token: userC.token };
  b = { token: userB.token, id: userB.user.id, panel: panelFor(userB.user) };
});

const fresh = () => panelData().clear();

describe("Rechnung und Angebot als PDF", () => {
  const invoice = (token: string | null, number: string) =>
    call(invoicePdf, `/api/invoices/${number}/pdf`, { token, params: { number } });
  const offer = (token: string | null, number: string) =>
    call(offerPdf, `/api/offers/${number}/pdf`, { token, params: { number } });

  it("eigene Rechnung und eigenes Angebot: PDF als Anhang", async () => {
    for (const res of [await invoice(a.token, INVOICE_A), await offer(a.token, OFFER), await invoice(b.token, INVOICE_B)]) {
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="[\w.-]+\.pdf"/);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(new TextDecoder().decode(res.bytes.subarray(0, 5))).toBe("%PDF-");
    }
    expect((await invoice(a.token, INVOICE_A)).text).toContain("K-9001");
  });

  it("fremde und erratene Nummern: 404 – in beide Richtungen", async () => {
    expect((await invoice(a.token, INVOICE_B)).status).toBe(404);
    expect((await invoice(b.token, INVOICE_A)).status).toBe(404);
    expect((await invoice(b.token, "2026-0031")).status).toBe(404);
    expect((await invoice(a.token, "2026-0043")).status).toBe(404);
    for (const bad of ["..", "../../x", "a/b", "2026 0042", "x".repeat(41), "%2e%2e", "", "2026-0042?x=1", "-0042", "2026..0042"]) {
      expect((await invoice(a.token, bad)).status, bad).toBe(404);
      expect((await offer(a.token, bad)).status, bad).toBe(404);
    }
    expect((await invoice(null, INVOICE_A)).status).toBe(401);
    expect((await offer(null, OFFER)).status).toBe(401);
  });

  it("einen Bereich, den der Kunde nicht hat, gibt es für ihn nicht: Angebote bei Kunde B → 404", async () => {
    expect((await b.panel.getMe()).features.offers).toBe(false);
    expect((await offer(b.token, OFFER)).status).toBe(404);
    expect((await call(accept, `/api/offers/${OFFER}/accept`, { token: b.token, method: "POST", params: { number: OFFER } })).status).toBe(404);
    expect((await call(respond, `/api/approvals/${APPROVAL}/respond`, { token: b.token, json: { decision: "approve" }, params: { id: APPROVAL } })).status).toBe(404);
  });
});

describe("Angebot annehmen", () => {
  const post = (token: string | null, number: string, extra: Record<string, unknown> = {}) =>
    call(accept, `/api/offers/${number}/accept`, { token, method: "POST", params: { number }, ...extra });

  it("von fremder Seite abgelehnt, ohne Sitzung abgelehnt, fremder Kunde: 404 – das Angebot bleibt offen", async () => {
    const rejected = auditRows("origin_rejected").length;
    expect((await post(a.token, OFFER, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(a.token, OFFER, { origin: null })).status).toBe(403);
    expect(auditRows("origin_rejected").length).toBe(rejected + 2);
    expect((await post(null, OFFER)).status).toBe(401);
    expect((await post(b.token, OFFER)).status).toBe(404);
    expect((await post(a.token, "P-2026-0099")).status).toBe(404);
    expect((await post(a.token, "../accept")).status).toBe(404);
    fresh();
    expect((await a.panel.getOffers()).items[0]).toMatchObject({ status: "sent", acceptedAt: null, acceptedBy: null });
    expect((await a.panel.getOverview()).offers).toEqual({ openCount: 1 });
  });

  it("annehmen: Stand, Zeitpunkt und Name – danach 409, auch für den Kollegen", async () => {
    const res = await post(a.token, OFFER);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ number: OFFER, status: "accepted", acceptedBy: "Ana Test" });
    expect(Date.parse(res.json.acceptedAt)).toBeGreaterThan(Date.now() - 60_000);

    const again = await post(a.token, OFFER);
    expect(again.status).toBe(409);
    expect(again.json).toEqual({ error: { code: "conflict" } });
    expect((await post(colleague.token, OFFER)).status).toBe(409);

    // die Liste zeigt den neuen Stand sofort (Zwischenspeicher des Benutzers ist verworfen)
    const offer = (await a.panel.getOffers()).items[0];
    expect(offer).toMatchObject({ status: "accepted", acceptedBy: "Ana Test", acceptedAt: res.json.acceptedAt });
    expect((await a.panel.getOverview()).offers).toEqual({ openCount: 0 });
  });
});

describe("Freigabe erteilen oder Änderungen wünschen", () => {
  const post = (token: string | null, id: string, json: unknown, extra: Record<string, unknown> = {}) =>
    call(respond, `/api/approvals/${id}/respond`, { token, json, params: { id }, ...extra });

  it("Änderungen: Kommentar ist Pflicht und höchstens 2000 Zeichen lang", async () => {
    expect((await post(a.token, APPROVAL, { decision: "changes" })).json.error).toEqual({ code: "invalid", fields: { comment: "required" } });
    expect((await post(a.token, APPROVAL, { decision: "changes", comment: "   \n " })).json.error.fields).toEqual({ comment: "required" });
    expect((await post(a.token, APPROVAL, { decision: "changes", comment: "x".repeat(2001) })).json.error.fields).toEqual({ comment: "too_long" });
    expect((await post(a.token, APPROVAL, { decision: "approve", comment: "x".repeat(2001) })).json.error.fields).toEqual({ comment: "too_long" });
    expect((await post(a.token, APPROVAL, { decision: "changes", comment: 7 })).status).toBe(400);
    expect((await post(a.token, APPROVAL, { decision: "reject", comment: "ne" })).json.error.fields).toEqual({ decision: "unknown" });
    expect((await post(a.token, APPROVAL, {})).status).toBe(400);
    expect((await post(a.token, APPROVAL, ["approve"])).status).toBe(400);
    fresh();
    expect((await a.panel.getApprovals()).items[0]?.status).toBe("pending");
  });

  it("von fremder Seite, ohne Sitzung, fremder Kunde, erratene Kennung: nichts ändert sich", async () => {
    expect((await post(a.token, APPROVAL, { decision: "approve" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(null, APPROVAL, { decision: "approve" })).status).toBe(401);
    expect((await post(b.token, APPROVAL, { decision: "approve" })).status).toBe(404);
    expect((await post(a.token, "90000000-0000-4000-8000-000000000002", { decision: "approve" })).status).toBe(404);
    expect((await post(a.token, "../respond", { decision: "approve" })).status).toBe(404);
    fresh();
    expect((await a.panel.getApprovals()).items[0]).toMatchObject({ status: "pending", respondedAt: null, respondedBy: null, comment: null });
  });

  it("Änderungen wünschen: gespeichert mit Kommentar, Datum und Name – danach 409", async () => {
    const res = await post(a.token, APPROVAL, { decision: "changes", comment: "  Naslov je predug.\r\nSkratite ga.  " });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: APPROVAL, status: "changes_requested", respondedBy: "Ana Test", comment: "Naslov je predug.\nSkratite ga." });
    expect(Date.parse(res.json.respondedAt)).toBeGreaterThan(Date.now() - 60_000);

    expect((await post(a.token, APPROVAL, { decision: "approve" })).status).toBe(409);
    expect((await post(colleague.token, APPROVAL, { decision: "changes", comment: "još nešto" })).status).toBe(409);
    const stored = (await a.panel.getApprovals()).items[0];
    expect(stored).toMatchObject({ status: "changes_requested", comment: "Naslov je predug.\nSkratite ga.", respondedBy: "Ana Test" });
    expect((await a.panel.getOverview()).approvals).toEqual({ pendingCount: 0 });
  });
});
