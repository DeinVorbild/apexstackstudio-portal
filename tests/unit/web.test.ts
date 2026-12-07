import { describe, expect, it } from "vitest";
import { isActive, sectionsFor, tabbarSplit, type NavFeatures } from "@/lib/nav";
import { isSameOrigin } from "@/lib/origin";
import { buildCsp } from "@/lib/security-headers";
import { cookieIsSecure, isLocalHost, sessionCookieName, sessionCookieOptions } from "@/lib/session-cookie";
import { intlLocale, isLang, langFromLocale } from "@/lib/langs";

const base = { secFetchSite: null, host: "localhost:3020", forwardedProto: null, configuredOrigin: null };

describe("Herkunftsprüfung für schreibende Aufrufe", () => {
  it("gleiche Adresse gilt, fremde nicht", () => {
    expect(isSameOrigin({ ...base, origin: "http://localhost:3020" })).toBe(true);
    expect(isSameOrigin({ ...base, origin: "http://localhost:3021" })).toBe(false);
    expect(isSameOrigin({ ...base, origin: "https://evil.example" })).toBe(false);
    expect(isSameOrigin({ ...base, origin: "http://localhost:3020.evil.example" })).toBe(false);
  });

  it("mit eingestellter Adresse zählt nur diese – der Host der Anfrage ist dann egal", () => {
    const configured = { ...base, host: "evil.example", configuredOrigin: "https://portal.apexstackstudio.com" };
    expect(isSameOrigin({ ...configured, origin: "https://portal.apexstackstudio.com" })).toBe(true);
    expect(isSameOrigin({ ...configured, origin: "https://evil.example" })).toBe(false);
    expect(isSameOrigin({ ...configured, origin: "http://portal.apexstackstudio.com" })).toBe(false);
    expect(isSameOrigin({ ...configured, origin: "https://fishgrill.apexstackstudio.com" })).toBe(false);
  });

  it("der Browser sagt „andere Seite“ → abgelehnt, auch wenn Origin passt", () => {
    expect(isSameOrigin({ ...base, origin: "http://localhost:3020", secFetchSite: "cross-site" })).toBe(false);
    expect(isSameOrigin({ ...base, origin: "http://localhost:3020", secFetchSite: "same-site" })).toBe(false);
    expect(isSameOrigin({ ...base, origin: "http://localhost:3020", secFetchSite: "same-origin" })).toBe(true);
  });

  it("ohne Origin nur, wenn der Browser „same-origin“ bestätigt", () => {
    expect(isSameOrigin({ ...base, origin: null })).toBe(false);
    expect(isSameOrigin({ ...base, origin: "null" })).toBe(false);
    expect(isSameOrigin({ ...base, origin: null, secFetchSite: "same-origin" })).toBe(true);
    expect(isSameOrigin({ ...base, origin: "kein-url" })).toBe(false);
    expect(isSameOrigin({ ...base, origin: "javascript:alert(1)" })).toBe(false);
  });

  it("hinter dem Proxy muss auch das Schema passen", () => {
    const proxied = { ...base, host: "portal.example", forwardedProto: "https" };
    expect(isSameOrigin({ ...proxied, origin: "https://portal.example" })).toBe(true);
    expect(isSameOrigin({ ...proxied, origin: "http://portal.example" })).toBe(false);
  });
});

describe("Sitzungs-Cookie", () => {
  it("httpOnly, sameSite=lax, 30 Tage; secure überall außer auf localhost", () => {
    expect(sessionCookieOptions(true)).toEqual({ httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 30 * 24 * 3600 });
    expect(sessionCookieOptions(false).secure).toBe(false);
    for (const host of ["localhost", "localhost:3020", "127.0.0.1:3020", "[::1]:3020", "panel.localhost"]) {
      expect(isLocalHost(host)).toBe(true);
      expect(cookieIsSecure(null, host)).toBe(false);
    }
    for (const host of ["portal.apexstackstudio.com", "localhost.evil.example", "192.168.1.5", null]) {
      expect(cookieIsSecure(null, host)).toBe(true);
    }
  });

  it("die eingestellte Adresse entscheidet vor dem Host", () => {
    expect(cookieIsSecure("https://portal.apexstackstudio.com", "localhost:3020")).toBe(true);
    expect(cookieIsSecure("http://localhost:3020", "portal.apexstackstudio.com")).toBe(false);
  });

  it("mit secure trägt der Name das Präfix __Host-", () => {
    expect(sessionCookieName(true)).toBe("__Host-apex_portal_session");
    expect(sessionCookieName(false)).toBe("apex_portal_session");
  });
});

describe("Content-Security-Policy", () => {
  it("Produktion: nur eigene Adresse und Nonce, kein Einbetten, keine Inline-Freigaben", () => {
    const csp = buildCsp({ nonce: "abc123", dev: false, https: true });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).toContain("style-src 'self' 'nonce-abc123'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:\/\//);
  });

  it("Entwicklung: nur dort zusätzlich, was Next zum Neuladen braucht", () => {
    const csp = buildCsp({ nonce: "abc123", dev: true, https: false });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe("Navigation nach features", () => {
  const all: NavFeatures = { apps: true, visitors: true, uptime: true, domains: true, invoices: true, reports: true, chat: true, files: true, offers: true, approvals: true };
  const none: NavFeatures = { apps: false, visitors: false, uptime: false, domains: false, invoices: false, reports: false, chat: false, files: false, offers: false, approvals: false };

  it("zeigt nur Bereiche, die der Kunde hat – Überblick und Einstellungen immer", () => {
    expect(sectionsFor(all).map((s) => s.id)).toEqual(["overview", "apps", "visitors", "uptime", "messages", "files", "billing", "approvals", "reports", "domains", "settings"]);
    expect(sectionsFor(none).map((s) => s.id)).toEqual(["overview", "settings"]);
    expect(sectionsFor(null).map((s) => s.id)).toEqual(["overview", "settings"]);
    expect(sectionsFor({ ...none, invoices: true }).map((s) => s.id)).toContain("billing");
    expect(sectionsFor({ ...none, offers: true }).map((s) => s.id)).toContain("billing");
  });

  it("untere Leiste: bis fünf direkt, sonst vier nach Rang und der Rest unter „Više“", () => {
    const five = sectionsFor({ ...none, chat: true, files: true, invoices: true });
    expect(tabbarSplit(five)).toEqual({ main: five, more: [] });
    const split = tabbarSplit(sectionsFor(all));
    expect(split.main.map((s) => s.id)).toEqual(["overview", "messages", "apps", "billing"]);
    expect(split.more.map((s) => s.id)).toEqual(["visitors", "uptime", "files", "approvals", "reports", "domains", "settings"]);
  });

  it("aktiver Bereich: Projektseiten gehören zum Überblick", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/", "/projekti/abc")).toBe(true);
    expect(isActive("/", "/poruke")).toBe(false);
    expect(isActive("/poruke", "/poruke")).toBe(true);
    expect(isActive("/poruke", "/poruke/1")).toBe(true);
    expect(isActive("/po", "/poruke")).toBe(false);
  });
});

describe("Sprachen", () => {
  it("me, en, de – mit gültigen Kürzeln für Datum und Zahlen", () => {
    expect(isLang("me")).toBe(true);
    expect(isLang("sr")).toBe(false);
    expect(isLang(undefined)).toBe(false);
    expect(intlLocale("me")).toBe("sr-Latn-ME");
    expect(langFromLocale("sr-Latn-ME")).toBe("me");
    expect(langFromLocale("de-DE")).toBe("de");
    expect(langFromLocale("fr")).toBe("me");
    const date = new Date("2026-11-15T12:00:00Z");
    const month = new Intl.DateTimeFormat(intlLocale("me"), { month: "long", timeZone: "UTC" }).format(date);
    expect(month).toMatch(/^novemb/i); // lateinische Schrift, nicht kyrillisch
  });
});
