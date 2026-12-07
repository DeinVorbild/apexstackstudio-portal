import { describe, expect, it, vi } from "vitest";
import { CACHE_TTL_MS, withCache } from "@/server/cc/cache";
import { CcError } from "@/server/cc/errors";
import type { Ctx, PanelData } from "@/server/cc/panel-data";
import { Secret } from "@/server/crypto";

const ctxA: Ctx = { key: new Secret("cpk_a_schluessel_1234"), userId: "konto-a" };
const ctxB: Ctx = { key: new Secret("cpk_b_schluessel_5678"), userId: "konto-b" };

function fake() {
  const calls: string[] = [];
  const impl = {
    async getMe(ctx: Ctx) {
      calls.push(`getMe:${ctx.userId}`);
      return { who: ctx.userId, n: calls.length };
    },
    async getUptime(ctx: Ctx, days: number) {
      calls.push(`getUptime:${ctx.userId}:${days}`);
      return { days };
    },
    async getProjects(ctx: Ctx) {
      calls.push(`getProjects:${ctx.userId}`);
      throw new CcError("unavailable");
    },
    async getChat(ctx: Ctx) {
      calls.push(`getChat:${ctx.userId}`);
      return { items: [], hasMore: false };
    },
    async updatePreferences(ctx: Ctx) {
      calls.push(`updatePreferences:${ctx.userId}`);
      return { emailNotifications: true, language: "me" };
    },
    async lookupInvitation(token: string) {
      calls.push(`lookup:${token.slice(0, 4)}`);
      if (token.startsWith("nein")) throw new CcError("not_found");
      if (token.startsWith("stoe")) throw new CcError("unavailable");
      return { customer: { name: "Test d.o.o.", language: "me" }, email: "a@b.example", name: null, allowEmailChange: false, expiresAt: "x" };
    },
    async redeemInvitation(token: string) {
      calls.push(`redeem:${token.slice(0, 4)}`);
      return { userId: "u", key: "cpk_x", customer: { number: "K", name: "N", language: "me" } };
    },
  };
  return { calls, data: withCache(impl as unknown as PanelData) };
}

describe("Zwischenspeicher je Benutzer", () => {
  it("zweite Abfrage kommt aus dem Speicher, nach Ablauf wird neu gefragt", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T10:00:00Z"));
    const { calls, data } = fake();
    const first = await data.getMe(ctxA);
    expect(await data.getMe(ctxA)).toBe(first);
    expect(calls).toEqual(["getMe:konto-a"]);
    vi.setSystemTime(Date.now() + (CACHE_TTL_MS.getMe ?? 0) + 1);
    await data.getMe(ctxA);
    expect(calls).toHaveLength(2);
  });

  it("gleichzeitige Abfragen teilen sich einen Aufruf", async () => {
    const { calls, data } = fake();
    await Promise.all([data.getMe(ctxA), data.getMe(ctxA), data.getMe(ctxA)]);
    expect(calls).toEqual(["getMe:konto-a"]);
  });

  it("jeder Benutzer hat seine eigenen Einträge; der Schlüssel steckt nie im Speicherschlüssel", async () => {
    const { calls, data } = fake();
    const a = (await data.getMe(ctxA)) as unknown as { who: string };
    const b = (await data.getMe(ctxB)) as unknown as { who: string };
    expect(a.who).toBe("konto-a");
    expect(b.who).toBe("konto-b");
    expect(calls).toEqual(["getMe:konto-a", "getMe:konto-b"]);
    // gleicher Schlüsseltext, anderes Konto → trotzdem getrennt
    const twin: Ctx = { key: ctxA.key, userId: "konto-c" };
    expect(((await data.getMe(twin)) as unknown as { who: string }).who).toBe("konto-c");
  });

  it("verschiedene Angaben sind verschiedene Einträge", async () => {
    const { calls, data } = fake();
    await data.getUptime(ctxA, 30);
    await data.getUptime(ctxA, 90);
    await data.getUptime(ctxA, 30);
    expect(calls).toEqual(["getUptime:konto-a:30", "getUptime:konto-a:90"]);
  });

  it("Fehler werden nicht aufbewahrt", async () => {
    const { calls, data } = fake();
    await expect(data.getProjects(ctxA)).rejects.toMatchObject({ code: "unavailable" });
    await expect(data.getProjects(ctxA)).rejects.toMatchObject({ code: "unavailable" });
    expect(calls).toEqual(["getProjects:konto-a", "getProjects:konto-a"]);
  });

  it("Chat wird nie zwischengespeichert", async () => {
    const { calls, data } = fake();
    await data.getChat(ctxA);
    await data.getChat(ctxA);
    expect(calls).toHaveLength(2);
  });

  it("nach dem Schreiben sind die Einträge dieses Benutzers weg – die der anderen bleiben", async () => {
    const { calls, data } = fake();
    await data.getMe(ctxA);
    await data.getMe(ctxB);
    await data.updatePreferences(ctxA, { language: "de" });
    await data.getMe(ctxA);
    await data.getMe(ctxB);
    expect(calls).toEqual(["getMe:konto-a", "getMe:konto-b", "updatePreferences:konto-a", "getMe:konto-a"]);
    data.forgetUser("konto-b");
    await data.getMe(ctxB);
    expect(calls).toHaveLength(5);
  });

  it("Einladung: gefunden 2 Minuten, „gibt es nicht“ 30 Sekunden, Störung gar nicht gemerkt", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T11:00:00Z"));
    const { calls, data } = fake();
    await data.lookupInvitation("gut-token");
    await data.lookupInvitation("gut-token");
    await expect(data.lookupInvitation("nein-token")).rejects.toMatchObject({ code: "not_found" });
    await expect(data.lookupInvitation("nein-token")).rejects.toMatchObject({ code: "not_found" });
    await expect(data.lookupInvitation("stoerung")).rejects.toMatchObject({ code: "unavailable" });
    await expect(data.lookupInvitation("stoerung")).rejects.toMatchObject({ code: "unavailable" });
    expect(calls).toEqual(["lookup:gut-", "lookup:nein", "lookup:stoe", "lookup:stoe"]);

    vi.setSystemTime(Date.now() + 31_000);
    await expect(data.lookupInvitation("nein-token")).rejects.toMatchObject({ code: "not_found" });
    await data.lookupInvitation("gut-token");
    expect(calls).toHaveLength(5);

    // nach dem Einlösen ist der Eintrag weg
    await data.redeemInvitation("gut-token", "a@b.example", "A");
    await data.lookupInvitation("gut-token");
    expect(calls.slice(-2)).toEqual(["redeem:gut-", "lookup:gut-"]);
  });

  it("hält Abstand zur Grenze des Control Centers (10 Einladungs-Aufrufe pro Minute)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
    const { calls, data } = fake();
    for (let i = 0; i < 6; i++) await data.lookupInvitation(`gut${i}-token`);
    await expect(data.lookupInvitation("gut9-token")).rejects.toMatchObject({ code: "rate_limited" });
    // Einlösen hat Vorrang: noch drei Aufrufe frei
    for (let i = 0; i < 3; i++) await data.redeemInvitation(`gut${i}-token`, "a@b.example", "A");
    await expect(data.redeemInvitation("gut5-token", "a@b.example", "A")).rejects.toMatchObject({ code: "rate_limited" });
    expect(calls.filter((c) => c.startsWith("lookup")).length).toBe(6);
    expect(calls.filter((c) => c.startsWith("redeem")).length).toBe(3);
    vi.setSystemTime(Date.now() + 61_000);
    await data.lookupInvitation("gut9-token");
  });
});
