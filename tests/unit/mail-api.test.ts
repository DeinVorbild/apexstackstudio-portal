import { call } from "../helpers/route";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as folders } from "@/app/api/mail/[mailbox]/folders/route";
import { POST as flags } from "@/app/api/mail/[mailbox]/flags/route";
import { GET as attachment } from "@/app/api/mail/[mailbox]/messages/[uid]/attachments/[attachment]/route";
import { GET as message } from "@/app/api/mail/[mailbox]/messages/[uid]/route";
import { GET as list } from "@/app/api/mail/[mailbox]/messages/route";
import { POST as move } from "@/app/api/mail/[mailbox]/move/route";
import { POST as send } from "@/app/api/mail/[mailbox]/send/route";
import { GET as frame } from "@/app/okvir/posta/[mailbox]/[uid]/route";
import { panelFor, type BoundPanelData } from "@/server/cc/client";
import { resetMockMail } from "@/server/cc/mock/mail";
import { registerUser } from "../helpers/users";

/**
 * „E-pošta“ über die Route-Handler (Beispieldaten): Rechte, Liste, Öffnen, Rahmen, Anhang,
 * Markieren, Löschen, Senden – und dass ein Kunde ohne den Bereich nichts sieht.
 */

const INFO = "b0000000-0000-4000-8000-000000000011";
const OTHER_CUSTOMER_BOX = "b0000000-0000-4000-8000-000000000031"; // gehört „dritter“

let a: { token: string; panel: BoundPanelData };
let b: { token: string }; // „zweiter“: Bereich aus
let c: { token: string }; // „dritter“: eigenes Postfach

beforeAll(async () => {
  const userA = await registerUser("test", { name: "Ana Test" });
  const userB = await registerUser("zweiter", { name: "Marko Zweiter" });
  const userC = await registerUser("dritter", { name: "Jelena Treća" });
  a = { token: userA.token, panel: panelFor(userA.user) };
  b = { token: userB.token };
  c = { token: userC.token };
});

beforeEach(() => resetMockMail());

const p = (mailbox: string, extra: Record<string, string> = {}) => ({ params: { mailbox, ...extra } });

function multipart(messageJson: unknown, files: File[] = []): FormData {
  const form = new FormData();
  form.append("message", JSON.stringify(messageJson));
  for (const f of files) form.append("file", f);
  return form;
}

describe("E-pošta: Zugang", () => {
  it("/me meldet den Bereich nur beim Kunden mit Postfach", async () => {
    expect((await a.panel.getMe()).features.mail).toBe(true);
    expect((await a.panel.getMailboxes()).items.map((m) => m.address)).toEqual(["info@test-doo.example", "direktor@test-doo.example"]);
  });

  it("ohne Anmeldung 401, ohne Bereich 404, fremdes Postfach 404", async () => {
    expect((await call(folders, `/api/mail/${INFO}/folders`, { token: null, ...p(INFO) })).status).toBe(401);
    expect((await call(folders, `/api/mail/${INFO}/folders`, { token: b.token, ...p(INFO) })).status).toBe(404);
    expect((await call(folders, `/api/mail/${OTHER_CUSTOMER_BOX}/folders`, { token: a.token, ...p(OTHER_CUSTOMER_BOX) })).status).toBe(404);
    expect((await call(folders, `/api/mail/${INFO}/folders`, { token: c.token, ...p(INFO) })).status).toBe(404);
    expect((await call(folders, "/api/mail/nicht-gueltig/folders", { token: a.token, ...p("nicht-gueltig") })).status).toBe(404);
  });

  it("schreibende Aufrufe nur von der eigenen Seite", async () => {
    const res = await call(flags, `/api/mail/${INFO}/flags`, { token: a.token, origin: "https://boese.example", json: { folder: "INBOX", uids: [1], seen: true }, ...p(INFO) });
    expect(res.status).toBe(403);
  });
});

describe("E-pošta: lesen", () => {
  it("Ordner mit Ungelesen, Liste neueste zuerst, Suche", async () => {
    const f = await call(folders, `/api/mail/${INFO}/folders`, { token: a.token, ...p(INFO) });
    expect(f.status).toBe(200);
    expect(f.json.items.find((x: { specialUse: string }) => x.specialUse === "inbox")).toMatchObject({ path: "INBOX", unseen: 2 });
    const l = await call(list, `/api/mail/${INFO}/messages?folder=INBOX`, { token: a.token, ...p(INFO) });
    expect(l.status).toBe(200);
    expect(l.json.items[0].subject).toContain("Upit za rezervaciju");
    expect(l.json.total).toBe(7);
    const s = await call(list, `/api/mail/${INFO}/messages?folder=INBOX&q=vino`, { token: a.token, ...p(INFO) });
    expect(s.json.items.map((i: { subject: string }) => i.subject)).toEqual(["Ponuda za vino – nova sezona"]);
    expect((await call(list, `/api/mail/${INFO}/messages?folder=INBOX&page=x`, { token: a.token, ...p(INFO) })).status).toBe(400);
  });

  it("öffnen markiert als gelesen; das HTML geht nicht als JSON an die Seite", async () => {
    const l = await call(list, `/api/mail/${INFO}/messages?folder=INBOX`, { token: a.token, ...p(INFO) });
    const uid = String(l.json.items[0].uid);
    const m = await call(message, `/api/mail/${INFO}/messages/${uid}?folder=INBOX`, { token: a.token, ...p(INFO, { uid }) });
    expect(m.status).toBe(200);
    expect(m.json).toMatchObject({ seen: true, hasHtml: true, from: { address: "ana.kovacevic@gmail.example" } });
    expect(m.json.html).toBeUndefined();
    const again = await call(list, `/api/mail/${INFO}/messages?folder=INBOX`, { token: a.token, ...p(INFO) });
    expect(again.json.items[0].seen).toBe(true);
  });

  it("Rahmen: eigenes Dokument, CSP ohne Skripte, Sandbox, externe Bilder erst auf Wunsch", async () => {
    const l = await call(list, `/api/mail/${INFO}/messages?folder=INBOX&q=newsletter`, { token: a.token, ...p(INFO) });
    const uid = String(l.json.items[0].uid);
    const blocked = await call(frame, `/okvir/posta/${INFO}/${uid}?folder=INBOX`, { token: a.token, ...p(INFO, { uid }) });
    expect(blocked.status).toBe(200);
    expect(blocked.headers.get("content-type")).toContain("text/html");
    const csp = blocked.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("img-src data:;");
    expect(csp).toMatch(/sandbox allow-same-origin allow-popups/);
    expect(csp).not.toContain("allow-scripts");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(blocked.text).not.toContain("newsletter.example/banner.png");
    expect(blocked.text).toContain("Ljeto u Budvi");
    const shown = await call(frame, `/okvir/posta/${INFO}/${uid}?folder=INBOX&images=1`, { token: a.token, ...p(INFO, { uid }) });
    expect(shown.text).toContain("newsletter.example/banner.png");
    expect(shown.headers.get("content-security-policy")).toContain("img-src data: https:");
  });

  it("Rahmen: reiner Text wird maskiert und Adressen werden zu Links; Fehler ohne JSON", async () => {
    const l = await call(list, `/api/mail/${INFO}/messages?folder=INBOX&q=Perović`, { token: a.token, ...p(INFO) });
    const uid = String(l.json.items[0].uid);
    const doc = await call(frame, `/okvir/posta/${INFO}/${uid}?folder=INBOX`, { token: a.token, ...p(INFO, { uid }) });
    expect(doc.text).toContain('class="plain"');
    const missing = await call(frame, `/okvir/posta/${INFO}/9999?folder=INBOX`, { token: a.token, ...p(INFO, { uid: "9999" }) });
    expect(missing.status).toBe(404);
    expect(missing.text).not.toContain("{");
    const anonymous = await call(frame, `/okvir/posta/${INFO}/${uid}?folder=INBOX`, { token: null, ...p(INFO, { uid }) });
    expect(anonymous.status).toBe(401);
  });

  it("Anhang immer als Download mit sicherem Typ", async () => {
    const l = await call(list, `/api/mail/${INFO}/messages?folder=INBOX&q=vino`, { token: a.token, ...p(INFO) });
    const uid = String(l.json.items[0].uid);
    const res = await call(attachment, `/api/mail/${INFO}/messages/${uid}/attachments/0?folder=INBOX`, { token: a.token, ...p(INFO, { uid, attachment: "0" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="ponuda-2027.pdf"/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    const none = await call(attachment, `/api/mail/${INFO}/messages/${uid}/attachments/7?folder=INBOX`, { token: a.token, ...p(INFO, { uid, attachment: "7" }) });
    expect(none.status).toBe(404);
  });

  it("Mailserver nicht erreichbar → 502 mail_unavailable", async () => {
    const before = process.env.APEX_CC_MOCK_CASE;
    process.env.APEX_CC_MOCK_CASE = "mail_down";
    try {
      const res = await call(folders, `/api/mail/${INFO}/folders`, { token: a.token, ...p(INFO) });
      expect(res.status).toBe(502);
      expect(res.json).toEqual({ error: { code: "mail_unavailable" } });
    } finally {
      process.env.APEX_CC_MOCK_CASE = before;
    }
  });
});

describe("E-pošta: ändern und senden", () => {
  it("markieren, als ungelesen, in den Papierkorb", async () => {
    const l = await call(list, `/api/mail/${INFO}/messages?folder=INBOX`, { token: a.token, ...p(INFO) });
    const uid = l.json.items[3].uid as number;
    expect((await call(flags, `/api/mail/${INFO}/flags`, { token: a.token, json: { folder: "INBOX", uids: [uid], flagged: true }, ...p(INFO) })).status).toBe(204);
    expect((await call(flags, `/api/mail/${INFO}/flags`, { token: a.token, json: { folder: "INBOX", uids: [uid] }, ...p(INFO) })).status).toBe(400);
    expect((await call(flags, `/api/mail/${INFO}/flags`, { token: a.token, json: { folder: "INBOX", uids: ["1"], seen: true }, ...p(INFO) })).status).toBe(400);
    expect((await call(move, `/api/mail/${INFO}/move`, { token: a.token, json: { folder: "INBOX", uids: [uid], to: "trash" }, ...p(INFO) })).status).toBe(204);
    const inbox = await call(list, `/api/mail/${INFO}/messages?folder=INBOX`, { token: a.token, ...p(INFO) });
    expect(inbox.json.total).toBe(6);
    const trash = await call(list, `/api/mail/${INFO}/messages?folder=INBOX.Trash`, { token: a.token, ...p(INFO) });
    expect(trash.json.items.some((i: { flagged: boolean }) => i.flagged)).toBe(true);
    expect((await call(move, `/api/mail/${INFO}/move`, { token: a.token, json: { folder: "INBOX", uids: [1], to: "Nema" }, ...p(INFO) })).status).toBe(404);
  });

  it("senden mit Anhang: Kopie in „Poslato“, Absender ist das Postfach", async () => {
    const res = await call(send, `/api/mail/${INFO}/send`, {
      token: a.token,
      headers: { "idempotency-key": "test-send-0001" },
      body: multipart({ to: ["ana.kovacevic@gmail.example"], cc: [], subject: "Re: Upit", text: "Poštovana,\nimamo sto." }, [new File(["meni"], "meni.txt", { type: "text/plain" })]),
      ...p(INFO),
    });
    expect(res.status).toBe(201);
    expect(res.json).toEqual({ sent: true, savedToSent: true });
    const sent = await call(list, `/api/mail/${INFO}/messages?folder=INBOX.Sent`, { token: a.token, ...p(INFO) });
    expect(sent.json.items[0]).toMatchObject({ subject: "Re: Upit", from: { address: "info@test-doo.example" }, hasAttachments: true });
  });

  it("senden: Empfänger und Inhalt werden geprüft", async () => {
    const bad = (body: unknown) => call(send, `/api/mail/${INFO}/send`, { token: a.token, body: multipart(body), ...p(INFO) });
    expect((await bad({ to: [], subject: "x", text: "y" })).json.error.fields).toEqual({ to: "format" });
    expect((await bad({ to: ["keine-adresse"], subject: "x", text: "y" })).status).toBe(400);
    expect((await bad({ to: ["a@b.example"], subject: "", text: " " })).json.error.fields).toEqual({ text: "required" });
    expect((await bad({ to: ["a@b.example"], cc: ["x"], subject: "x", text: "y" })).json.error.fields).toEqual({ cc: "format" });
    const json = await call(send, `/api/mail/${INFO}/send`, { token: a.token, json: { to: ["a@b.example"] }, ...p(INFO) });
    expect(json.status).toBe(400);
    const noFeature = await call(send, `/api/mail/${INFO}/send`, { token: b.token, body: multipart({ to: ["a@b.example"], subject: "x", text: "y" }), ...p(INFO) });
    expect(noFeature.status).toBe(404);
  });
});
