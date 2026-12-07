import { runAction, visitor, writtenCookies, SESSION_COOKIE } from "../helpers/route";
import { describe, expect, it } from "vitest";
import { changePasswordAction, logoutEverywhereAction, setNotificationsAction } from "@/app/(panel)/podesavanja/actions";
import { setLanguageAction } from "@/app/actions/auth";
import { INITIAL_PASSWORD_STATE, type NotificationsState } from "@/components/panel/write/settings/state";
import { auditRows } from "@/server/audit";
import { login, logoutEverywhere } from "@/server/auth";
import { panelData, panelFor } from "@/server/cc/client";
import { createSession, findSession } from "@/server/session";
import { findUserById } from "@/server/users";
import { META, PASSWORD, registerUser } from "../helpers/users";

/**
 * Einstellungen: Passwort ändern (beendet andere Sitzungen), E-Mail-Mitteilungen, Sprache,
 * „überall abmelden“ – über die Server-Aktionen der Seite, mit Herkunftsprüfung.
 */

const NEW_PASSWORD = "ganz-neues-passwort-2026";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

const passwordForm = (current: string, next: string, repeat = next) => form({ current, password: next, passwordRepeat: repeat });

describe("Passwort ändern", () => {
  it("prüft die Eingaben, bevor irgendetwas geändert wird", async () => {
    const { token, user, email } = await registerUser("test");
    visitor({ token });
    const run = (data: FormData) => changePasswordAction(INITIAL_PASSWORD_STATE, data);

    expect(await run(passwordForm("", "", ""))).toMatchObject({
      status: "error",
      formError: "check",
      fieldErrors: { current: "required", password: "required", passwordRepeat: "required" },
      attempt: 1,
    });
    expect((await run(passwordForm(PASSWORD, "kurz"))).fieldErrors).toEqual({ password: "tooShort" });
    expect((await run(passwordForm(PASSWORD, "x".repeat(201)))).fieldErrors).toEqual({ password: "tooLong" });
    expect((await run(passwordForm(PASSWORD, NEW_PASSWORD, `${NEW_PASSWORD}x`))).fieldErrors).toEqual({ passwordRepeat: "mismatch" });
    expect((await run(passwordForm(PASSWORD, PASSWORD))).fieldErrors).toEqual({ password: "sameAsOld" });
    expect((await run(passwordForm("falsches-passwort-1", NEW_PASSWORD))).fieldErrors).toEqual({ current: "wrongCurrent" });

    // nichts davon hat das Passwort geändert
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(true);
    expect(auditRows("password_changed").filter((r) => r.user_id === user.id)).toHaveLength(0);
  });

  it("ändert das Passwort, beendet alle anderen Sitzungen und lässt diese bestehen", async () => {
    const { token, user, email } = await registerUser("test");
    const phone = createSession(user.id, "Handy");
    const laptop = createSession(user.id, "Laptop");
    visitor({ token });

    const result = await changePasswordAction(INITIAL_PASSWORD_STATE, passwordForm(PASSWORD, NEW_PASSWORD));
    expect(result).toEqual({ status: "success", attempt: 1 });

    expect(findSession(token)?.user.id).toBe(user.id);
    expect(findSession(phone.token)).toBeNull();
    expect(findSession(laptop.token)).toBeNull();
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(false);
    expect((await login({ email, password: NEW_PASSWORD }, META)).ok).toBe(true);
    expect(auditRows("password_changed").filter((r) => r.user_id === user.id)).toHaveLength(1);
    // weder Passwort noch Token im Protokoll
    const log = JSON.stringify(auditRows());
    expect(log).not.toContain(NEW_PASSWORD);
    expect(log).not.toContain(token);
  });

  it("von fremder Seite abgelehnt; ohne Sitzung zur Anmeldung", async () => {
    const { token, email } = await registerUser("test");
    visitor({ token, origin: "https://evil.example" });
    expect(await changePasswordAction(INITIAL_PASSWORD_STATE, passwordForm(PASSWORD, NEW_PASSWORD))).toMatchObject({
      status: "error",
      formError: "origin",
    });
    visitor({ token, origin: null });
    expect((await changePasswordAction(INITIAL_PASSWORD_STATE, passwordForm(PASSWORD, NEW_PASSWORD))).formError).toBe("origin");
    expect((await login({ email, password: PASSWORD }, META)).ok).toBe(true);

    visitor({ token: null });
    const anonymous = await runAction(() => changePasswordAction(INITIAL_PASSWORD_STATE, passwordForm(PASSWORD, NEW_PASSWORD)));
    expect(anonymous.redirect).toBe("/prijava?stanje=sesija");
  });

  it("das Passwort eines anderen Kontos lässt sich nicht ändern – es zählt nur die eigene Sitzung", async () => {
    const victim = await registerUser("test", { password: "passwort-des-opfers-1" });
    const attacker = await registerUser("zweiter");
    visitor({ token: attacker.token });
    // der Angreifer kennt das Passwort des Opfers – es nützt ihm nichts: geprüft wird gegen SEIN Konto
    const data = passwordForm("passwort-des-opfers-1", NEW_PASSWORD);
    data.append("userId", victim.user.id);
    data.append("email", victim.email);
    expect((await changePasswordAction(INITIAL_PASSWORD_STATE, data)).fieldErrors).toEqual({ current: "wrongCurrent" });
    expect((await login({ email: victim.email, password: "passwort-des-opfers-1" }, META)).ok).toBe(true);
    expect(findSession(victim.token)).not.toBeNull();
  });

  it("Bremse: nach zehn Versuchen in 15 Minuten ist Schluss", async () => {
    const { token } = await registerUser("test");
    visitor({ token });
    for (let i = 0; i < 10; i++) {
      const state = await changePasswordAction(INITIAL_PASSWORD_STATE, passwordForm(`falsch-falsch-${i}`, NEW_PASSWORD));
      expect(state.fieldErrors).toEqual({ current: "wrongCurrent" });
    }
    const blocked = await changePasswordAction(INITIAL_PASSWORD_STATE, passwordForm(PASSWORD, NEW_PASSWORD));
    expect(blocked).toMatchObject({ status: "error", formError: "rateLimited" });
    expect(blocked.fieldErrors).toBeUndefined();
  });
});

describe("E-Mail-Mitteilungen", () => {
  const start: NotificationsState = { status: "idle", value: true, attempt: 0 };

  it("aus und wieder an – gespeichert im Control Center, nur für diesen Benutzer", async () => {
    const mine = await registerUser("test");
    const colleague = await registerUser("test");
    visitor({ token: mine.token });

    const off = await setNotificationsAction(start, form({ enabled: "0" }));
    expect(off).toEqual({ status: "saved", value: false, attempt: 1 });
    expect((await panelFor(mine.user).getMe()).preferences.emailNotifications).toBe(false);
    expect((await panelFor(colleague.user).getMe()).preferences.emailNotifications).toBe(true);

    const on = await setNotificationsAction(off, form({ enabled: "1" }));
    expect(on).toEqual({ status: "saved", value: true, attempt: 2 });
    expect((await panelFor(mine.user).getMe()).preferences.emailNotifications).toBe(true);
  });

  it("lehnt ab: fremde Seite, unklarer Wert; bei einer Störung bleibt der alte Stand", async () => {
    const { token, user } = await registerUser("test");
    visitor({ token, origin: "https://evil.example" });
    expect(await setNotificationsAction(start, form({ enabled: "0" }))).toEqual({ status: "error", value: true, attempt: 1 });
    visitor({ token });
    expect((await setNotificationsAction(start, form({ enabled: "vielleicht" }))).status).toBe("error");
    expect((await setNotificationsAction(start, form({}))).status).toBe("error");

    process.env.APEX_CC_MOCK_CASE = "error";
    expect(await setNotificationsAction(start, form({ enabled: "0" }))).toEqual({ status: "error", value: true, attempt: 1 });
    delete process.env.APEX_CC_MOCK_CASE;
    panelData().forgetUser(user.id);
    expect((await panelFor(user).getMe()).preferences.emailNotifications).toBe(true);
  });

  it("ohne Sitzung zur Anmeldung; gesperrter Zugang: abgemeldet mit Hinweis", async () => {
    visitor({ token: null });
    expect((await runAction(() => setNotificationsAction(start, form({ enabled: "0" })))).redirect).toBe("/prijava?stanje=sesija");

    const { token } = await registerUser("test");
    visitor({ token });
    process.env.APEX_CC_MOCK_CASE = "unauthorized";
    const blocked = await runAction(() => setNotificationsAction(start, form({ enabled: "0" })));
    delete process.env.APEX_CC_MOCK_CASE;
    expect(blocked.redirect).toBe("/prijava?stanje=iskljucen");
    expect(findSession(token)).toBeNull();
  });
});

describe("Sprache", () => {
  it("wechselt im Panel und im Control Center und setzt das Cookie", async () => {
    const { token, user } = await registerUser("test");
    visitor({ token });
    const done = await runAction(() => setLanguageAction(form({ lang: "de" })));
    expect(done.redirect).toBe("/");
    expect(findUserById(user.id)?.language).toBe("de");
    expect(findSession(token)?.user.language).toBe("de");
    expect((await panelFor(user).getMe()).preferences.language).toBe("de");
    expect(writtenCookies().find((c) => c.name === "apex_portal_lang")).toMatchObject({ value: "de" });

    // unbekannte Sprache und fremde Seite: nichts ändert sich
    await runAction(() => setLanguageAction(form({ lang: "fr" })));
    visitor({ token, origin: "https://evil.example" });
    await runAction(() => setLanguageAction(form({ lang: "en" })));
    expect(findUserById(user.id)?.language).toBe("de");
  });
});

describe("Überall abmelden", () => {
  it("beendet alle Sitzungen des Kontos – auch die aktuelle – und nur dieses Kontos", async () => {
    const mine = await registerUser("test");
    const other = await registerUser("test");
    const phone = createSession(mine.user.id, "Handy");
    visitor({ token: mine.token });

    const done = await runAction(() => logoutEverywhereAction());
    expect(done.redirect).toBe("/prijava?stanje=odjava");
    expect(findSession(mine.token)).toBeNull();
    expect(findSession(phone.token)).toBeNull();
    expect(findSession(other.token)).not.toBeNull();
    // das Cookie ist gelöscht
    expect(writtenCookies().find((c) => c.name === SESSION_COOKIE)).toMatchObject({ value: "" });
    const entry = auditRows("logout_everywhere").filter((r) => r.user_id === mine.user.id);
    expect(entry).toHaveLength(1);
    expect(JSON.parse(entry[0]?.detail ?? "{}")).toEqual({ sessions: 2 });
    // anmelden geht danach wieder
    expect((await login({ email: mine.email, password: PASSWORD }, META)).ok).toBe(true);
  });

  it("von fremder Seite: niemand wird abgemeldet", async () => {
    const { token, user } = await registerUser("test");
    visitor({ token, origin: "https://evil.example" });
    const done = await runAction(() => logoutEverywhereAction());
    expect(done.redirect).toBe("/podesavanja");
    expect(findSession(token)?.user.id).toBe(user.id);
  });

  it("logoutEverywhere zählt die beendeten Sitzungen", async () => {
    const { user, token } = await registerUser("test");
    createSession(user.id, null);
    createSession(user.id, null);
    expect(logoutEverywhere(user.id)).toBe(3);
    expect(findSession(token)).toBeNull();
    expect(logoutEverywhere(user.id)).toBe(0);
  });
});
