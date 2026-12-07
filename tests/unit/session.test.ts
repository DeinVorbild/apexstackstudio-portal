import { describe, expect, it, vi } from "vitest";
import { logout } from "@/server/auth";
import { db } from "@/server/db";
import {
  SESSION_TTL_MS,
  createSession,
  deleteSessionsOfUser,
  findSession,
  hashToken,
  purgeExpiredSessions,
} from "@/server/session";
import { setDisabled } from "@/server/users";
import { registerUser } from "../helpers/users";

const DAY = 86_400_000;

describe("Sitzungen", () => {
  it("anlegen: zufälliges Token, in der Datenbank nur der Hash", async () => {
    const { user, token } = await registerUser();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = db().prepare("SELECT * FROM sessions WHERE user_id = ?").all(user.id) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(hashToken(token));
    expect(JSON.stringify(rows)).not.toContain(token);
    // auch sonst steht das Token nirgends in der Datenbankdatei
    const dump = JSON.stringify(
      ["users", "sessions", "audit", "login_attempts", "password_resets"].map((t) => db().prepare(`SELECT * FROM ${t}`).all()),
    );
    expect(dump).not.toContain(token);

    const session = findSession(token);
    expect(session?.user.id).toBe(user.id);
    expect(session?.user.customerName).toBe("Test d.o.o.");
    // das Sitzungsobjekt trägt keinen Schlüssel
    expect(JSON.stringify(session)).not.toContain("cpk_");
  });

  it("zwei Sitzungen bekommen verschiedene Token", async () => {
    const { user } = await registerUser();
    const a = createSession(user.id, "a");
    const b = createSession(user.id, "b");
    expect(a.token).not.toBe(b.token);
  });

  it("unbekanntes, leeres oder verformtes Token gilt nicht", async () => {
    await registerUser();
    expect(findSession(null)).toBeNull();
    expect(findSession("")).toBeNull();
    expect(findSession("x".repeat(43))).toBeNull();
    expect(findSession("' OR 1=1 --")).toBeNull();
  });

  it("verlängern: jede Nutzung schiebt das Ende um 30 Tage hinaus", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-11-01T10:00:00Z").getTime();
    vi.setSystemTime(start);
    const { user } = await registerUser();
    const { token, expiresAt } = createSession(user.id, null);
    expect(expiresAt).toBe(start + SESSION_TTL_MS);

    vi.setSystemTime(start + 20 * DAY);
    expect(findSession(token)?.expiresAt).toBe(start + 20 * DAY + SESSION_TTL_MS);

    // 25 Tage später (45 Tage nach dem Anlegen): ohne Verlängerung wäre sie längst abgelaufen
    vi.setSystemTime(start + 45 * DAY);
    expect(findSession(token)?.user.id).toBe(user.id);
  });

  it("ablaufen: 30 Tage ohne Nutzung beenden die Sitzung", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-11-01T10:00:00Z").getTime();
    vi.setSystemTime(start);
    const { user } = await registerUser();
    const { token } = createSession(user.id, null);

    vi.setSystemTime(start + SESSION_TTL_MS - 1000);
    expect(findSession(token)).not.toBeNull(); // kurz vor Ablauf noch gültig (und dabei verlängert)

    const other = createSession(user.id, null);
    vi.setSystemTime(Date.now() + SESSION_TTL_MS + 1000);
    expect(findSession(other.token)).toBeNull();
    // die abgelaufene Sitzung ist auch aus der Datenbank verschwunden
    expect(db().prepare("SELECT 1 FROM sessions WHERE token_hash = ?").get(hashToken(other.token))).toBeUndefined();
    expect(purgeExpiredSessions()).toBeGreaterThanOrEqual(1);
  });

  it("abmelden beendet genau diese Sitzung", async () => {
    const { user, token } = await registerUser();
    const second = createSession(user.id, null);
    logout(token, user.id);
    expect(findSession(token)).toBeNull();
    expect(findSession(second.token)?.user.id).toBe(user.id);
  });

  it("alle Sitzungen eines Benutzers beenden – optional bis auf die aktuelle", async () => {
    const { user, token } = await registerUser();
    const second = createSession(user.id, null);
    const third = createSession(user.id, null);
    expect(deleteSessionsOfUser(user.id, hashToken(second.token))).toBe(2);
    expect(findSession(token)).toBeNull();
    expect(findSession(third.token)).toBeNull();
    expect(findSession(second.token)).not.toBeNull();
  });

  it("gesperrtes Konto: Sitzungen gelten sofort nicht mehr", async () => {
    const { user, token } = await registerUser();
    setDisabled(user.id, true);
    expect(findSession(token)).toBeNull();
    setDisabled(user.id, false);
    expect(findSession(token)).toBeNull(); // die alte Sitzung bleibt beendet
  });
});
