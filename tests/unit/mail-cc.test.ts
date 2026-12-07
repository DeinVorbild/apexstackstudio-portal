import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { CcError } from "@/server/cc/client";
import type { Ctx } from "@/server/cc/panel-data";
import { PortalV1Adapter } from "@/server/cc/portal-v1";
import { Secret } from "@/server/crypto";
import { mailFrameCsp, mailFrameDocument, textToHtml } from "@/server/mail-frame";
import { parseRecipients, prefixedSubject } from "@/components/panel/mail/rules";
import { NAV_SECTIONS, sectionsFor, type NavFeatures } from "@/lib/nav";
import { startFakeCc, type FakeCc } from "../helpers/fake-cc";

/**
 * „E-pošta“ gegen das Control Center (Schnittstelle 3d, Adapter portalV1), der Rahmen, die Regeln der
 * Eingabe und die Texte in drei Sprachen.
 */

const KEY = "cpk_live_1111222233334444555566667777aaaa";
const ctx: Ctx = { key: new Secret(KEY), userId: "panel-user-mail" };
const BOX = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

let cc: FakeCc;
let adapter: PortalV1Adapter;

beforeAll(async () => {
  cc = await startFakeCc();
  adapter = new PortalV1Adapter({ baseUrl: cc.baseUrl, serviceKey: null, timeoutMs: 400 });
});
afterEach(() => cc.reset());
afterAll(() => cc.close());

async function failure(run: () => Promise<unknown>): Promise<CcError> {
  try {
    await run();
  } catch (err) {
    expect(err).toBeInstanceOf(CcError);
    expect(String(err)).not.toContain(KEY);
    return err as CcError;
  }
  throw new Error("Fehler erwartet");
}

describe("portalV1: E-pošta", () => {
  it("Postfächer und Ordner mit Kundenschlüssel; Unbekanntes fällt weg", async () => {
    cc.on("GET /mail/mailboxes", { status: 200, json: { items: [{ id: BOX, address: "info@konoba.me", displayName: null, status: "ok", imapHost: "geheim" }] } });
    const boxes = await adapter.getMailboxes(ctx);
    expect(boxes.items).toEqual([{ id: BOX, address: "info@konoba.me", displayName: null, status: "ok" }]);
    expect(cc.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);

    cc.on(`GET /mail/${BOX}/folders`, { status: 200, json: { items: [{ path: "INBOX", name: "INBOX", specialUse: "inbox", total: 3, unseen: 1 }, { path: "X", name: "X", specialUse: "komisch", total: 0, unseen: 0 }] } });
    const folders = await adapter.getMailFolders(ctx, BOX);
    expect(folders.items[1]?.specialUse).toBeNull();
  });

  it("Liste: Ordner, Seite, Größe und Suche als Query – kodiert", async () => {
    cc.on(`GET /mail/${BOX}/messages`, { status: 200, json: { folder: "INBOX.Sent", total: 0, page: 2, pageSize: 50, items: [] } });
    await adapter.getMailMessages(ctx, BOX, { folder: "INBOX.Sent", page: 2, pageSize: 500, search: "  Ana & Marko " });
    const url = new URL(`http://x${cc.calls[0]?.url}`);
    expect(url.searchParams.get("folder")).toBe("INBOX.Sent");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("100");
    expect(url.searchParams.get("search")).toBe("Ana & Marko");
  });

  it("Nachricht mit und ohne externe Bilder; Anhang als Datenstrom", async () => {
    const msg = { uid: 7, folder: "INBOX", subject: "Hi", from: { name: "A", address: "a@b.me" }, to: [], cc: [], replyTo: [], date: null, messageId: "<x@y>", seen: true, flagged: false, html: "<p>Hi</p>", text: "Hi", hasRemoteImages: false, attachments: [{ id: "0", filename: "a.pdf", contentType: "application/pdf", sizeBytes: 3, inline: false }] };
    cc.on(`GET /mail/${BOX}/messages/7`, { status: 200, json: msg });
    await adapter.getMailMessage(ctx, BOX, "INBOX", 7, true);
    expect(cc.calls[0]?.url).toContain("remoteImages=1");
    await adapter.getMailMessage(ctx, BOX, "INBOX", 7, false);
    expect(cc.calls[1]?.url).not.toContain("remoteImages");

    cc.on(`GET /mail/${BOX}/messages/7/attachments/0`, { status: 200, body: Buffer.from("PDF"), headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="ponuda.pdf"' } });
    const file = await adapter.downloadMailAttachment(ctx, BOX, "INBOX", 7, "0");
    expect(file).toMatchObject({ name: "ponuda.pdf", mime: "application/octet-stream" });
  });

  it("prüft vor dem Aufruf: Postfach, UID, Anhang, Ordner", async () => {
    expect((await failure(() => adapter.getMailFolders(ctx, "../admin"))).code).toBe("not_found");
    expect((await failure(() => adapter.getMailMessage(ctx, BOX, "INBOX", 0, false))).code).toBe("not_found");
    expect((await failure(() => adapter.downloadMailAttachment(ctx, BOX, "INBOX", 1, "../x"))).code).toBe("not_found");
    expect((await failure(() => adapter.getMailMessages(ctx, BOX, { folder: "IN\nBOX" }))).code).toBe("not_found");
    expect((await failure(() => adapter.setMailFlags(ctx, BOX, "INBOX", [1], {}))).code).toBe("invalid");
    expect(cc.calls).toHaveLength(0);
  });

  it("Flags, Verschieben und Senden mit Idempotency-Key; Anhänge als base64", async () => {
    cc.on(`POST /mail/${BOX}/flags`, { status: 204 });
    cc.on(`POST /mail/${BOX}/move`, { status: 204 });
    cc.on(`POST /mail/${BOX}/send`, { status: 201, json: { sent: true, savedToSent: true } });
    await adapter.setMailFlags(ctx, BOX, "INBOX", [3, 4], { seen: false });
    expect(JSON.parse(cc.calls[0]!.body)).toEqual({ folder: "INBOX", uids: [3, 4], seen: false });
    await adapter.moveMail(ctx, BOX, "INBOX", [3], "trash");
    expect(JSON.parse(cc.calls[1]!.body)).toEqual({ folder: "INBOX", uids: [3], to: "trash" });
    const sent = await adapter.sendMail(
      ctx,
      BOX,
      { to: ["ana@gmail.com"], cc: [], bcc: ["x@y.me"], subject: "Re:\r\nBcc: boese@x.me", text: "Hvala", inReplyTo: "<m1@x>", attachments: [{ filename: "a.txt", contentType: "text/plain", data: new TextEncoder().encode("abc") }] },
      "mail-key-12345678",
    );
    expect(sent).toEqual({ sent: true, savedToSent: true });
    const call = cc.calls[2]!;
    expect(call.headers["idempotency-key"]).toBe("mail-key-12345678");
    const body = JSON.parse(call.body);
    expect(body.subject).toBe("Re: Bcc: boese@x.me");
    expect(body.bcc).toEqual(["x@y.me"]);
    expect(body.attachments).toEqual([{ filename: "a.txt", contentType: "text/plain", base64: "YWJj" }]);
    expect((await failure(() => adapter.sendMail(ctx, BOX, { to: ["kein"], subject: "", text: "" }))).fields).toEqual({ to: "format" });
  });

  it("502 mail_unavailable → eigener Fehler (vorübergehend); 404 bleibt not_found", async () => {
    cc.on(`GET /mail/${BOX}/folders`, { status: 502, json: { error: { code: "mail_unavailable", details: { reason: "auth" } } } });
    const err = await failure(() => adapter.getMailFolders(ctx, BOX));
    expect(err.code).toBe("mail_unavailable");
    expect(err.temporary).toBe(true);
    cc.on(`GET /mail/${BOX}/folders`, { status: 404, json: { error: { code: "not_found" } } });
    expect((await failure(() => adapter.getMailFolders(ctx, BOX))).code).toBe("not_found");
  });
});

describe("Rahmen und Regeln", () => {
  it("Rahmen: Text wird maskiert, nur http(s) wird zum Link", () => {
    const html = textToHtml('<script>x</script> https://a.me/?q=1&b=2 javascript:alert(1)');
    expect(html).not.toContain("<script>");
    expect(html).toContain('href="https://a.me/?q=1&amp;b=2"');
    expect(html).not.toContain('href="javascript');
    expect(mailFrameDocument({ html: null, text: "Hi" })).toContain('<base target="_blank">');
    expect(mailFrameCsp(false)).not.toMatch(/script-src|allow-scripts/);
  });

  it("Empfänger lesen, Vorsilben nicht verdoppeln", () => {
    expect(parseRecipients("Ana <ana@x.me>, marko@y.me; ana@x.me\nnix")).toEqual({ addresses: ["ana@x.me", "marko@y.me"], invalid: ["nix"] });
    expect(prefixedSubject("Re", "Re: Upit")).toBe("Re: Upit");
    expect(prefixedSubject("Re", "Odg: Upit")).toBe("Odg: Upit");
    expect(prefixedSubject("Fwd", "Upit")).toBe("Fwd: Upit");
  });

  it("Bereich nur mit features.mail – fehlt der Schalter, bleibt alles wie bisher", () => {
    const all: NavFeatures = { apps: true, visitors: true, uptime: true, domains: true, invoices: true, reports: true, chat: true, files: true, offers: true, approvals: true };
    expect(sectionsFor(all).some((s) => s.id === "mail")).toBe(false);
    expect(sectionsFor({ ...all, mail: true }).map((s) => s.id)).toContain("mail");
    expect(NAV_SECTIONS.find((s) => s.id === "mail")?.href).toBe("/e-posta");
  });
});

describe("Texte „E-pošta“ in drei Sprachen", () => {
  type Tree = { [key: string]: string | Tree };
  const flat = (tree: Tree, prefix = ""): Record<string, string> =>
    Object.entries(tree).reduce<Record<string, string>>((out, [k, v]) => {
      const key = prefix ? `${prefix}.${k}` : k;
      return typeof v === "string" ? { ...out, [key]: v } : { ...out, ...flat(v, key) };
    }, {});
  const load = (lang: string) => flat(JSON.parse(fs.readFileSync(path.join(process.cwd(), `src/messages/${lang}.email.json`), "utf8")) as Tree);
  const me = load("me");
  const en = load("en");
  const de = load("de");
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it("gleiche Schlüssel, nichts leer, gleiche Platzhalter", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(me).sort());
    expect(Object.keys(de).sort()).toEqual(Object.keys(me).sort());
    for (const key of Object.keys(me)) {
      for (const lang of [me, en, de]) expect(lang[key]?.trim()).toBeTruthy();
      expect(vars(en[key]!)).toEqual(vars(me[key]!));
      expect(vars(de[key]!)).toEqual(vars(me[key]!));
    }
  });

  it("Anrede: me „ti“, de „Sie“", () => {
    expect(Object.values(me).join("\n")).not.toMatch(/\b(Vaš[aeiu]?|Vam|Pokušajte|Izaberite|Sačekajte)\b/);
    expect(Object.values(de).join("\n")).not.toMatch(/\b(du|dein|deine|deinen|dich|dir)\b/i);
  });
});
