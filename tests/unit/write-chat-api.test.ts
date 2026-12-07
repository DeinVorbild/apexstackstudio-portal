import { call } from "../helpers/route";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as getMessages, POST as postMessage } from "@/app/api/chat/messages/route";
import { POST as postRead } from "@/app/api/chat/read/route";
import { GET as getUnread } from "@/app/api/chat/unread/route";
import { GET as getUpdates } from "@/app/api/chat/updates/route";
import { POST as postFile } from "@/app/api/files/route";
import { compareIds } from "@/components/panel/write/chat-model";
import { auditRows } from "@/server/audit";
import { addMockReply, markMockChatReadByApexStack } from "@/server/cc/mock/adapter";
import { findSession } from "@/server/session";
import { registerUser } from "../helpers/users";

/**
 * Chat über die Route-Handler – genau der Weg des Browsers: Sitzung aus dem Cookie, Herkunft,
 * Eingaben, Datenschicht (Beispieldaten). Reihenfolge, Nachladen, doppeltes Absenden, Gelesen,
 * Rechtetrennung, Herkunftsprüfung.
 */

let a: { token: string; name: string };
let b: { token: string };
const KEY = () => crypto.randomUUID();

interface Msg {
  id: string;
  from: string;
  text: string;
  authorName: string;
  attachments: Array<{ fileId: string; name: string }>;
}

beforeAll(async () => {
  const userA = await registerUser("test", { name: "Ana Test" });
  const userB = await registerUser("zweiter", { name: "Marko Zweiter" });
  a = { token: userA.token, name: "Ana Test" };
  b = { token: userB.token };
});

describe("Chat: Verlauf und Reihenfolge", () => {
  it("liefert die neuesten Nachrichten zuerst und nur die Felder der Schnittstelle", async () => {
    const res = await call(getMessages, "/api/chat/messages", { token: a.token });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const items = res.json.items as Msg[];
    expect(items.map((m) => m.id)).toEqual(["1002", "1001"]);
    expect(res.json.hasMore).toBe(false);
    expect(Object.keys(items[0] ?? {}).sort()).toEqual(["at", "attachments", "authorName", "from", "id", "text"]);
    expect(items[0]).toMatchObject({ from: "apexstack", authorName: "Leo" });
  });

  it("ältere nachladen: Seiten zu je 50, lückenlos, ohne Doppelte, bis zum Anfang", async () => {
    for (let i = 1; i <= 120; i++) addMockReply("test", `Poruka ${i}`);
    const seen: string[] = [];
    let before: string | undefined;
    let pages = 0;
    for (;;) {
      const res = await call(getMessages, before ? `/api/chat/messages?before=${before}` : "/api/chat/messages", { token: a.token });
      expect(res.status).toBe(200);
      const items = res.json.items as Msg[];
      expect(items.length).toBeLessThanOrEqual(50);
      // innerhalb der Seite: neueste zuerst
      for (let i = 1; i < items.length; i++) expect(compareIds(items[i - 1]?.id ?? "", items[i]?.id ?? "")).toBeGreaterThan(0);
      // schließt an die vorige Seite an
      if (before && items[0]) expect(compareIds(items[0].id, before)).toBeLessThan(0);
      seen.push(...items.map((m) => m.id));
      pages += 1;
      if (!res.json.hasMore) break;
      before = items[items.length - 1]?.id;
    }
    expect(pages).toBe(3);
    expect(seen).toHaveLength(122);
    expect(new Set(seen).size).toBe(122);
    expect(seen[seen.length - 1]).toBe("1001");
  });

  it("Neues abholen: nur Nachrichten nach dem Zeiger, älteste zuerst, dazu Ungelesen-Zahl und Gelesen-Stand", async () => {
    const all = await call(getMessages, "/api/chat/messages", { token: a.token });
    const newest = (all.json.items as Msg[])[0]?.id ?? "";
    const nothing = await call(getUpdates, `/api/chat/updates?after=${newest}`, { token: a.token });
    expect(nothing.json.items).toEqual([]);
    expect(nothing.json.unread).toBe(121); // 1002 und die 120 eingespielten

    const first = addMockReply("test", "Prva nova");
    const second = addMockReply("test", "Druga nova");
    const res = await call(getUpdates, `/api/chat/updates?after=${newest}`, { token: a.token });
    expect((res.json.items as Msg[]).map((m) => m.id)).toEqual([first.id, second.id]);
    expect(res.json.unread).toBe(123);
    expect(res.json.readUpTo).toBe("1001");
  });

  it("Zeiger werden streng geprüft – nichts davon erreicht die Datenschicht", async () => {
    for (const bad of ["abc", "1 OR 1=1", "-1", "1.5", "9".repeat(21), "../1", "%00"]) {
      expect((await call(getMessages, `/api/chat/messages?before=${encodeURIComponent(bad)}`, { token: a.token })).status).toBe(400);
      expect((await call(getUpdates, `/api/chat/updates?after=${encodeURIComponent(bad)}`, { token: a.token })).status).toBe(400);
      expect((await call(getUnread, `/api/chat/unread?after=${encodeURIComponent(bad)}`, { token: a.token })).status).toBe(400);
    }
  });
});

describe("Chat: Senden", () => {
  it("sendet Text, kürzt den Rand, behält Zeilenumbrüche und nennt den Benutzer als Verfasser", async () => {
    const res = await call(postMessage, "/api/chat/messages", {
      token: a.token,
      json: { text: "  Prvi red\r\nDrugi red  " },
      headers: { "idempotency-key": KEY() },
    });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ from: "customer", authorName: "Ana Test", text: "Prvi red\nDrugi red", attachments: [] });
    const updates = await call(getUpdates, `/api/chat/updates?after=${Number(res.json.id) - 1}`, { token: a.token });
    expect((updates.json.items as Msg[]).map((m) => m.id)).toEqual([res.json.id]);
  });

  it("doppeltes Absenden: derselbe Idempotency-Key legt die Nachricht nur einmal an – auch beim Wiederholen", async () => {
    const key = KEY();
    const send = () =>
      call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "Samo jednom" }, headers: { "idempotency-key": key } });
    const first = await send();
    const [second, third] = await Promise.all([send(), send()]);
    expect(first.status).toBe(201);
    expect(second.json.id).toBe(first.json.id);
    expect(third.json.id).toBe(first.json.id);

    const all = await call(getMessages, "/api/chat/messages", { token: a.token });
    expect((all.json.items as Msg[]).filter((m) => m.text === "Samo jednom")).toHaveLength(1);

    // ein neuer Schlüssel ist eine neue Nachricht
    const other = await call(postMessage, "/api/chat/messages", {
      token: a.token,
      json: { text: "Samo jednom" },
      headers: { "idempotency-key": KEY() },
    });
    expect(other.json.id).not.toBe(first.json.id);
  });

  it("derselbe Schlüssel für einen anderen Aufruf (Datei statt Nachricht) wird abgelehnt: 409", async () => {
    const key = KEY();
    const sent = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "ključ je potrošen" }, headers: { "idempotency-key": key } });
    expect(sent.status).toBe(201);
    const form = new FormData();
    form.append("file", new File([new TextEncoder().encode("x")], "isti-kljuc.txt"));
    const reused = await call(postFile, "/api/files", { token: a.token, body: form, headers: { "idempotency-key": key } });
    expect(reused.status).toBe(409);
    expect(reused.json).toEqual({ error: { code: "conflict" } });
  });

  it("derselbe Schlüssel bei einem anderen Benutzer ist eine eigene Nachricht", async () => {
    const key = KEY();
    const mine = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "od A" }, headers: { "idempotency-key": key } });
    const theirs = await call(postMessage, "/api/chat/messages", { token: b.token, json: { text: "von B" }, headers: { "idempotency-key": key } });
    expect(theirs.status).toBe(201);
    expect(theirs.json.id).not.toBe(mine.json.id);
    expect(theirs.json.text).toBe("von B");
  });

  it("lehnt ab: leer, zu lang, zu viele Dateien, falsche Form, falscher Schlüssel", async () => {
    const post = (json: unknown, headers: Record<string, string> = {}) =>
      call(postMessage, "/api/chat/messages", { token: a.token, json, headers });
    expect((await post({ text: "   " })).json.error).toMatchObject({ code: "invalid", fields: { text: "required" } });
    expect((await post({ text: "x".repeat(4001) })).json.error.fields).toEqual({ text: "too_long" });
    expect((await post({ text: "x".repeat(4000) })).status).toBe(201);
    expect((await post({})).status).toBe(400);
    expect((await post({ text: 5 })).status).toBe(400);
    expect((await post({ text: "a", fileIds: "f1" })).status).toBe(400);
    expect((await post({ text: "a", fileIds: ["../etc/passwd"] })).status).toBe(400);
    const eleven = Array.from({ length: 11 }, (_, i) => `f0000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`);
    expect((await post({ text: "a", fileIds: eleven })).json.error.fields).toEqual({ fileIds: "too_many" });
    expect((await post({ text: "a" }, { "idempotency-key": "kurz" })).status).toBe(400);
    expect((await post({ text: "a" }, { "idempotency-key": "x".repeat(101) })).status).toBe(400);
    // kein JSON
    const raw = await call(postMessage, "/api/chat/messages", { token: a.token, body: "text=hallo", headers: { "content-type": "text/plain" } });
    expect(raw.status).toBe(400);
    // zu großer Rumpf
    const big = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "a", pad: "x".repeat(70_000) } });
    expect(big.status).toBe(400);
  });

  it("mit Anhang: erst hochladen, dann senden – nur mit eigenen Dateien", async () => {
    const upload = async (token: string, name: string) => {
      const form = new FormData();
      form.append("file", new File([new TextEncoder().encode("sadrzaj")], name, { type: "text/plain" }));
      const res = await call(postFile, "/api/files", { token, body: form });
      expect(res.status).toBe(201);
      return res.json.id as string;
    };
    const own = await upload(a.token, "moj.txt");
    const foreign = await upload(b.token, "fremd.txt");

    const ok = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "", fileIds: [own, own] } });
    expect(ok.status).toBe(201);
    expect(ok.json.text).toBe("");
    expect(ok.json.attachments).toEqual([{ fileId: own, name: "moj.txt", sizeBytes: 7, mime: "text/plain" }]);

    const stolen = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "pogledaj", fileIds: [foreign] } });
    expect(stolen.status).toBe(400);
    const guessed = await call(postMessage, "/api/chat/messages", {
      token: a.token,
      json: { text: "pogledaj", fileIds: ["f0000000-0000-4000-8000-000000000021"] }, // Beispieldatei von Kunde B
    });
    expect(guessed.status).toBe(400);
    const all = await call(getMessages, "/api/chat/messages", { token: a.token });
    expect(JSON.stringify(all.json)).not.toContain("fremd.txt");
    expect(JSON.stringify(all.json)).not.toContain("zeitplan.pdf");
  });
});

describe("Chat: gelesen", () => {
  it("„gelesen“ melden senkt die Ungelesen-Zahl – und geht nie zurück", async () => {
    const before = await call(getUnread, "/api/chat/unread", { token: a.token });
    expect(before.status).toBe(200);
    expect(before.json.unread).toBeGreaterThan(100);
    expect(Object.keys(before.json).sort()).toEqual(["lastId", "unread"]);

    const reply = addMockReply("test", "Jesi li vidjela?");
    const withNew = await call(getUnread, `/api/chat/unread?after=${before.json.lastId}`, { token: a.token });
    expect(withNew.json.unread).toBe(before.json.unread + 1);
    expect(withNew.json.lastId).toBe(reply.id);

    expect((await call(postRead, "/api/chat/read", { token: a.token, json: { upTo: reply.id } })).status).toBe(204);
    expect((await call(getUnread, `/api/chat/unread?after=${reply.id}`, { token: a.token })).json).toEqual({ unread: 0, lastId: reply.id });

    // ein älterer Stand ändert nichts mehr
    expect((await call(postRead, "/api/chat/read", { token: a.token, json: { upTo: "1002" } })).status).toBe(204);
    expect((await call(getUnread, "/api/chat/unread", { token: a.token })).json.unread).toBe(0);

    for (const bad of [{}, { upTo: 12 }, { upTo: "abc" }, { upTo: "1; DROP" }]) {
      expect((await call(postRead, "/api/chat/read", { token: a.token, json: bad })).status).toBe(400);
    }
  });

  it("Gelesen-Anzeige: readUpTo wandert, wenn ApexStack liest oder antwortet", async () => {
    const sent = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "Jesi li pročitao?" } });
    const state = () => call(getUpdates, `/api/chat/updates?after=${sent.json.id}`, { token: a.token });
    expect(compareIds((await state()).json.readUpTo, sent.json.id)).toBeLessThan(0);
    markMockChatReadByApexStack("test");
    expect((await state()).json.readUpTo).toBe(sent.json.id);

    const next = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "I ovo?" } });
    addMockReply("test", "Jesam.");
    expect((await state()).json.readUpTo).toBe(next.json.id);
  });
});

describe("Chat: Rechtetrennung und Zugang", () => {
  it("Kunde B sieht nichts aus dem Gespräch von A – auch nicht mit dessen Zeigern", async () => {
    const mine = await call(getMessages, "/api/chat/messages", { token: b.token });
    const own = new Set((mine.json.items as Msg[]).map((m) => m.id));
    const lastA = (await call(getMessages, "/api/chat/messages", { token: a.token })).json.items[0].id as string;

    const viaBefore = await call(getMessages, `/api/chat/messages?before=${Number(lastA) + 1000}`, { token: b.token });
    const viaAfter = await call(getUpdates, "/api/chat/updates?after=1", { token: b.token });
    for (const m of [...(viaBefore.json.items as Msg[]), ...(viaAfter.json.items as Msg[])]) expect(own.has(m.id)).toBe(true);
    expect(JSON.stringify([viaBefore.json, viaAfter.json])).not.toMatch(/Poruka \d|Samo jednom|Ana Test/);

    // B meldet „gelesen“ mit einer Kennung von A – bei A ändert sich nichts
    const fresh = addMockReply("test", "Nova za A");
    const unreadA = (await call(getUnread, "/api/chat/unread", { token: a.token })).json.unread;
    expect((await call(postRead, "/api/chat/read", { token: b.token, json: { upTo: fresh.id } })).status).toBe(204);
    expect((await call(getUnread, "/api/chat/unread", { token: a.token })).json.unread).toBe(unreadA);
    expect(unreadA).toBeGreaterThan(0);
  });

  it("ohne Sitzung: 401 – und keine Daten", async () => {
    for (const [handler, path] of [
      [getMessages, "/api/chat/messages"],
      [getUpdates, "/api/chat/updates"],
      [getUnread, "/api/chat/unread"],
    ] as const) {
      const res = await call(handler, path, { token: null });
      expect(res.status).toBe(401);
      expect(res.json).toEqual({ error: { code: "unauthorized" } });
    }
    expect((await call(getMessages, "/api/chat/messages", { token: "x".repeat(43) })).status).toBe(401);
    expect((await call(postMessage, "/api/chat/messages", { token: null, json: { text: "a" } })).status).toBe(401);
    expect((await call(postRead, "/api/chat/read", { token: null, json: { upTo: "1" } })).status).toBe(401);
  });

  it("Herkunftsprüfung: schreibende Aufrufe von einer fremden Seite werden abgelehnt und protokolliert", async () => {
    const count = async () => (await call(getMessages, "/api/chat/messages", { token: a.token })).json.items[0].id as string;
    const before = await count();
    const rejected = auditRows("origin_rejected").length;
    const attempts = [
      { origin: "https://evil.example" },
      { origin: "http://localhost:3021" },
      { origin: null },
      { origin: "null" },
      { origin: "http://localhost:3020", secFetchSite: "cross-site" },
    ];
    for (const attempt of attempts) {
      const send = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "von fremder Seite" }, ...attempt });
      expect(send.status).toBe(403);
      expect(send.json).toEqual({ error: { code: "forbidden" } });
      expect((await call(postRead, "/api/chat/read", { token: a.token, json: { upTo: "999999" }, ...attempt })).status).toBe(403);
    }
    expect(await count()).toBe(before);
    expect(auditRows("origin_rejected").length).toBe(rejected + attempts.length * 2);
    // mit Bestätigung des Browsers (same-origin) geht es auch ohne Origin
    const ok = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "ista stranica" }, origin: null, secFetchSite: "same-origin" });
    expect(ok.status).toBe(201);
  });

  it("Grenze erreicht (429): Antwort mit Retry-After, Sitzung bleibt", async () => {
    process.env.APEX_CC_MOCK_CASE = "rate_limited";
    const res = await call(getUpdates, "/api/chat/updates", { token: a.token });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("30");
    expect(res.json).toEqual({ error: { code: "rate_limited" } });
    const send = await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "kasnije" } });
    expect(send.status).toBe(429);
    delete process.env.APEX_CC_MOCK_CASE;
    expect(findSession(a.token)).not.toBeNull();
    expect((await call(getUpdates, "/api/chat/updates", { token: a.token })).status).toBe(200);
  });

  it("Störung im Control Center: neutrale Antwort ohne Einzelheiten", async () => {
    process.env.APEX_CC_MOCK_CASE = "error";
    const res = await call(getMessages, "/api/chat/messages", { token: a.token });
    expect(res.status).toBe(503);
    expect(res.json).toEqual({ error: { code: "unavailable" } });
    delete process.env.APEX_CC_MOCK_CASE;
  });

  it("in keiner Antwort steht ein Schlüssel oder ein Sitzungs-Token", async () => {
    const replies = [
      await call(getMessages, "/api/chat/messages", { token: a.token }),
      await call(getUpdates, "/api/chat/updates", { token: a.token }),
      await call(getUnread, "/api/chat/unread", { token: a.token }),
      await call(postMessage, "/api/chat/messages", { token: a.token, json: { text: "provjera" } }),
    ];
    for (const res of replies) {
      const everything = `${[...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n")}\n${res.text}`;
      expect(everything).not.toMatch(/cpk_|cps_/);
      expect(everything).not.toContain(a.token);
    }
  });

  it("gesperrter Zugang (401 vom Control Center): Antwort 401, alle Sitzungen des Kontos enden", async () => {
    const c = await registerUser("test", { name: "Blokirana Test" });
    expect((await call(getUnread, "/api/chat/unread", { token: c.token })).status).toBe(200);
    process.env.APEX_CC_MOCK_CASE = "unauthorized";
    const res = await call(getUpdates, "/api/chat/updates", { token: c.token });
    delete process.env.APEX_CC_MOCK_CASE;
    expect(res.status).toBe(401);
    expect(findSession(c.token)).toBeNull();
    expect(findSession(a.token)).not.toBeNull();
  });
});
