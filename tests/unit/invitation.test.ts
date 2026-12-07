import { beforeEach, describe, expect, it } from "vitest";
import { inspectInvitation, login, register } from "@/server/auth";
import { auditRows } from "@/server/audit";
import { panelData } from "@/server/cc/client";
import { createMockInvitation } from "@/server/cc/mock/adapter";
import { loadMockState } from "@/server/cc/mock/store";
import { decryptKey } from "@/server/crypto";
import { db } from "@/server/db";
import { findSession } from "@/server/session";
import { findUserByEmail } from "@/server/users";
import { META as BASE_META, PASSWORD } from "../helpers/users";

const input = (token: string, extra: Partial<{ name: string; password: string }> = {}) => ({
  token,
  name: extra.name ?? "Ana Test",
  password: extra.password ?? PASSWORD,
  language: "me" as const,
});

// Die Bremsen (je Adresse, je Minute) haben eigene Tests – hier sollen sie nicht stören.
let test = 0;
let META = BASE_META;
beforeEach(() => {
  test += 1;
  META = { ...BASE_META, ip: `198.18.0.${test}` };
  panelData().clear();
});

describe("Einladung einlösen", () => {
  it("zeigt Kunde, E-Mail und Name der Einladung", async () => {
    const token = createMockInvitation("test", { email: "ana@test.example", name: "Ana Test" });
    const check = await inspectInvitation(token, META);
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.invitation.customer).toEqual({ name: "Test d.o.o.", language: "me" });
      expect(check.invitation.email).toBe("ana@test.example");
      expect(check.invitation.name).toBe("Ana Test");
      expect(check.invitation.allowEmailChange).toBe(false);
    }
  });

  it("legt das Konto an, speichert den Schlüssel nur verschlüsselt und meldet an", async () => {
    const token = createMockInvitation("test", { email: "neu@test.example" });
    const result = await register(input(token, { name: "  Ana Test  " }), META);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.user).toMatchObject({ email: "neu@test.example", name: "Ana Test", customerName: "Test d.o.o.", customerNumber: "K-9001" });
    expect(findSession(result.token)?.user.id).toBe(result.user.id);

    const row = findUserByEmail("neu@test.example");
    expect(row).not.toBeNull();
    if (!row) return;
    expect(row.password_hash.startsWith("$argon2id$")).toBe(true);
    expect(row.key_ciphertext.startsWith("v1.")).toBe(true);
    // nirgends in der Datenbank steht der Schlüssel im Klartext
    const dump = JSON.stringify(
      ["users", "sessions", "audit", "login_attempts", "password_resets"].map((t) => db().prepare(`SELECT * FROM ${t}`).all()),
    );
    expect(dump).not.toContain("cpk_");
    expect(dump).not.toContain(PASSWORD);
    // entschlüsselt ist es der Schlüssel, den das Control Center ausgegeben hat
    const key = decryptKey(row.key_ciphertext, row.cc_user_id);
    expect(key.startsWith("cpk_")).toBe(true);
    expect(row.key_last4).toBe(key.slice(-4));
    // auch die Beispieldaten kennen nur den Hash
    expect(JSON.stringify(loadMockState())).not.toContain(key);
    // und das Protokoll nennt ihn nicht
    expect(JSON.stringify(auditRows("register"))).not.toContain("cpk_");

    expect((await login({ email: "neu@test.example", password: PASSWORD }, META)).ok).toBe(true);
  });

  it("die E-Mail kommt aus der Einladung – nie aus dem Formular", async () => {
    const token = createMockInvitation("test", { email: "FEST@Test.Example" });
    const result = await register(input(token), META);
    expect(result.ok && result.user.email).toBe("fest@test.example");
  });

  it("einmalig: dieselbe Einladung lässt sich nicht noch einmal einlösen – und wird als „benutzt“ erkannt", async () => {
    const token = createMockInvitation("test", { email: "einmal@test.example" });
    expect((await register(input(token), META)).ok).toBe(true);
    expect(await register(input(token), META)).toEqual({ ok: false, reason: "invitation_used" });
    expect(await inspectInvitation(token, META)).toEqual({ ok: false, reason: "used" });
    // gespeichert ist nur der Hash des Links
    expect(JSON.stringify(db().prepare("SELECT * FROM used_invitations").all())).not.toContain(token);
    expect(db().prepare("SELECT count(*) AS n FROM users WHERE email = ?").get("einmal@test.example")).toEqual({ n: 1 });
  });

  it("abgelaufen: Einladung gilt nicht mehr", async () => {
    const token = createMockInvitation("test", { email: "spaet@test.example", ttlMs: -1000 });
    expect(await inspectInvitation(token, META)).toEqual({ ok: false, reason: "invalid" });
    expect(await register(input(token), META)).toEqual({ ok: false, reason: "invitation_invalid" });
    expect(findUserByEmail("spaet@test.example")).toBeNull();
  });

  it("falsch: unbekanntes, verformtes oder fehlendes Token gilt nicht", async () => {
    createMockInvitation("test", { email: "echt@test.example" });
    for (const token of ["A".repeat(43), "kurz", "", "../../etc/passwd", "<script>"]) {
      expect(await inspectInvitation(token, META)).toEqual({ ok: false, reason: "invalid" });
      expect(await register(input(token), META)).toEqual({ ok: false, reason: "invitation_invalid" });
    }
    expect(await inspectInvitation(null, META)).toEqual({ ok: false, reason: "invalid" });
    expect(findUserByEmail("echt@test.example")).toBeNull();
  });

  it("gibt es zur E-Mail schon ein Konto, bleibt die Einladung unverbraucht", async () => {
    const first = createMockInvitation("test", { email: "doppelt@test.example" });
    expect((await register(input(first), META)).ok).toBe(true);
    const second = createMockInvitation("zweiter", { email: "doppelt@test.example" });
    expect(await register(input(second), META)).toEqual({ ok: false, reason: "email_taken" });
    // die Seite zeigt „schon benutzt“ …
    expect(await inspectInvitation(second, META)).toEqual({ ok: false, reason: "used" });
    // … die zweite Einladung wurde beim Control Center aber NICHT eingelöst
    expect((await panelData().lookupInvitation(second)).email).toBe("doppelt@test.example");
  });

  it("zu kurzes Passwort oder leerer Name: nichts wird eingelöst", async () => {
    const token = createMockInvitation("test", { email: "regeln@test.example" });
    expect(await register(input(token, { password: "kurz" }), META)).toEqual({ ok: false, reason: "input" });
    expect(await register(input(token, { name: "   " }), META)).toEqual({ ok: false, reason: "input" });
    expect((await inspectInvitation(token, META)).ok).toBe(true);
    expect(findUserByEmail("regeln@test.example")).toBeNull();
  });

  it("fehlt das Geheimnis zum Verschlüsseln, wird die Einladung nicht verbraucht", async () => {
    const token = createMockInvitation("test", { email: "ohne-geheimnis@test.example" });
    const saved = process.env.APEX_CC_KEY_SECRET;
    delete process.env.APEX_CC_KEY_SECRET;
    try {
      expect(await register(input(token), META)).toEqual({ ok: false, reason: "unavailable" });
    } finally {
      process.env.APEX_CC_KEY_SECRET = saved;
    }
    expect((await inspectInvitation(token, META)).ok).toBe(true);
    expect((await register(input(token), META)).ok).toBe(true);
  });

  it("Control Center nicht erreichbar: neutrale Antwort, kein Konto", async () => {
    const token = createMockInvitation("test", { email: "stoerung@test.example" });
    process.env.APEX_CC_MOCK_CASE = "invite_error";
    expect(await inspectInvitation(token, META)).toEqual({ ok: false, reason: "unavailable" });
    expect(await register(input(token), META)).toEqual({ ok: false, reason: "unavailable" });
    expect(findUserByEmail("stoerung@test.example")).toBeNull();
  });

  it("zweiter Beispielkunde: Konto gehört zu dessen Kunde und Sprache", async () => {
    const token = createMockInvitation("zweiter", { email: "buero@zweiter.example" });
    const result = await register({ ...input(token), language: "de" }, META);
    expect(result.ok && result.user).toMatchObject({ customerName: "Drugi Primjer d.o.o.", customerNumber: "K-9002", language: "de" });
  });
});
