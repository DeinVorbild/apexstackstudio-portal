import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Prüfung über HTTP gegen einen echten Server des Panels (Beispielmodus, eigene Datenbank, eigener
 * Ausgabeordner). Die Formulare werden so abgeschickt, wie ein Browser ohne JavaScript es täte.
 *
 *   npm run test:http         gegen den Entwicklungsserver (next dev)
 *   npm run test:http:prod    gegen den gebauten Server (next build + next start) – strenge CSP
 *
 * Kern: In KEINER Seiten- oder API-Antwort steht ein Schlüssel (cpk_…, cps_…) oder das
 * Sitzungs-Token im Klartext. Dazu Kopfzeilen, Herkunftsprüfung, Rechtetrennung über HTTP.
 * (Das Sitzungs-Token in Seiten lässt sich nur am gebauten Server streng prüfen – siehe unten.)
 */

const ROOT = path.resolve(__dirname, "../..");
const PROD = process.env.PORTAL_E2E_MODE === "start";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apex-portal-http-"));

// Kanarienvögel: Tauchen diese Werte in irgendeiner Antwort auf, ist etwas undicht.
const SERVICE_KEY = `cps_kanarienvogel_${randomBytes(12).toString("hex")}`;
const KEY_SECRET = randomBytes(32).toString("base64");
const PASSWORD = "http-test-lozinka-2026";
const NEW_PASSWORD = "http-test-nova-lozinka-2026";

let port = 0;
let base = "";
let server: ChildProcess | null = null;
let serverLog = "";

const env = (): NodeJS.ProcessEnv => ({
  ...process.env,
  NODE_ENV: PROD ? "production" : "development",
  PORTAL_DIST_DIR: PROD ? ".next-test-prod" : ".next-test",
  PORTAL_ORIGIN: base,
  PORTAL_DB_PATH: path.join(dir, "portal.db"),
  PORTAL_TRUST_PROXY: "0",
  APEX_CC_MOCK: "1",
  APEX_CC_MOCK_CASE: "",
  APEX_CC_MOCK_PATH: path.join(dir, "mock.json"),
  APEX_CC_URL: "http://127.0.0.1:9/api/portal/v1",
  APEX_CC_SERVICE_KEY: SERVICE_KEY,
  APEX_CC_KEY_SECRET: KEY_SECRET,
  MAIL_DRIVER: "file",
  MAIL_OUTBOX_DIR: path.join(dir, "outbox"),
  NEXT_TELEMETRY_DISABLED: "1",
});

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("kein Port"))));
    });
  });
}

// ---- kleiner Browser ohne JavaScript ------------------------------------------------------------

interface Reply {
  status: number;
  headers: Headers;
  body: string;
  location: string | null;
  setCookies: string[];
}

class Visitor {
  private readonly jar = new Map<string, string>();
  /** alles, was dieser Besucher je als Antwort bekommen hat */
  readonly seen: Array<{ what: string; status: number; text: string }> = [];

  cookie(name: string): string | undefined {
    return this.jar.get(name);
  }

  private cookieHeader(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private remember(setCookies: string[]) {
    for (const line of setCookies) {
      const [pair, ...attributes] = line.split(";");
      const index = (pair ?? "").indexOf("=");
      if (index < 0) continue;
      const name = (pair ?? "").slice(0, index).trim();
      const value = (pair ?? "").slice(index + 1).trim();
      const expired = attributes.some((a) => /^\s*max-age=0\s*$/i.test(a)) || value === "";
      if (expired) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }

  async request(method: string, pathname: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}): Promise<Reply> {
    const headers: Record<string, string> = { accept: "text/html,application/json", ...init.headers };
    if (this.jar.size) headers.cookie = this.cookieHeader();
    const res = await fetch(base + pathname, { method, headers, body: init.body, redirect: "manual" });
    const body = await res.text();
    const setCookies = res.headers.getSetCookie();
    this.remember(setCookies);
    // Kopfzeilen mitprüfen – nur das Sitzungs-Cookie selbst darf (und muss) das Token tragen
    const headerText = [...res.headers]
      .filter(([name]) => name !== "set-cookie")
      .map(([name, value]) => `${name}: ${value}`)
      .join("\n");
    this.seen.push({ what: `${method} ${pathname}`, status: res.status, text: `${headerText}\n\n${body}` });
    return { status: res.status, headers: res.headers, body, location: res.headers.get("location"), setCookies };
  }

  get(pathname: string, headers?: Record<string, string>) {
    return this.request("GET", pathname, { headers });
  }

  /** Seite holen und Weiterleitungen folgen (wie ein Browser). */
  async open(pathname: string): Promise<Reply & { path: string }> {
    let current = pathname;
    for (let i = 0; i < 6; i++) {
      const reply = await this.get(current);
      if (reply.status >= 300 && reply.status < 400 && reply.location) {
        current = reply.location.replace(base, "");
        continue;
      }
      return { ...reply, path: current };
    }
    throw new Error(`zu viele Weiterleitungen ab ${pathname}`);
  }

  /**
   * Formular einer Seite abschicken wie ein Browser ohne JavaScript: versteckte Felder der Seite
   * (darin steckt, welche Server-Aktion gemeint ist) plus die eigenen Eingaben, als multipart-POST
   * an die Adresse der Seite – mit der Kopfzeile Origin, die jeder Browser bei POST mitschickt.
   */
  async submit(
    pathname: string,
    marker: string,
    fields: Record<string, string>,
    options: { origin?: string | null; html?: string } = {},
  ): Promise<Reply> {
    const html = options.html ?? (await this.get(pathname)).body;
    const forms = [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[1] ?? "");
    const form = forms.find((inner) => inner.includes(marker));
    if (!form) throw new Error(`kein Formular mit ${marker} auf ${pathname}`);
    const data = new FormData();
    for (const input of form.matchAll(/<input\b[^>]*>/g)) {
      const tag = input[0];
      if (!/type="hidden"/.test(tag)) continue;
      const name = /name="([^"]*)"/.exec(tag)?.[1];
      if (name === undefined) continue;
      data.append(decode(name), decode(/value="([^"]*)"/.exec(tag)?.[1] ?? ""));
    }
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    const headers: Record<string, string> = { referer: base + pathname };
    if (options.origin !== null) headers.origin = options.origin ?? base;
    return this.request("POST", pathname, { body: data, headers });
  }
}

function decode(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const text = (html: string) => decode(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

type Customer = "test" | "zweiter" | "dritter";

/** Werkzeuge der Beispieldaten im Testprozess – sie arbeiten auf derselben Datei wie der Server. */
async function mockTools() {
  Object.assign(process.env, { APEX_CC_MOCK_PATH: path.join(dir, "mock.json"), APEX_CC_MOCK: "1" });
  return import("@/server/cc/mock/adapter");
}

async function invitation(customer: Customer, email: string, ttlMs?: number): Promise<string> {
  Object.assign(process.env, { APEX_CC_MOCK_PATH: path.join(dir, "mock.json"), APEX_CC_MOCK: "1" });
  const { createMockInvitation } = await import("@/server/cc/mock/adapter");
  return createMockInvitation(customer, { email, name: "Ana Http", ttlMs });
}

async function registerVisitor(customer: Customer, email: string): Promise<Visitor> {
  const visitor = new Visitor();
  const token = await invitation(customer, email);
  const page = await visitor.get(`/registracija?t=${token}`);
  expect(page.status).toBe(200);
  expect(page.body).toContain(email);
  const reply = await visitor.submit(`/registracija?t=${token}`, 'name="passwordRepeat"', { name: "Ana Http", password: PASSWORD, passwordRepeat: PASSWORD }, { html: page.body });
  expect(reply.status).toBe(303);
  expect(reply.location?.replace(base, "")).toBe("/");
  return visitor;
}

// ---- Server starten und beenden ----------------------------------------------------------------

beforeAll(async () => {
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const next = path.join(ROOT, "node_modules/.bin/next");
  if (PROD) {
    const build = spawnSync(next, ["build"], { cwd: ROOT, env: env(), encoding: "utf8" });
    if (build.status !== 0) throw new Error(`Build fehlgeschlagen:\n${build.stdout}\n${build.stderr}`);
  }
  server = spawn(next, PROD ? ["start", "-p", String(port), "-H", "127.0.0.1"] : ["dev", "--turbopack", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env: env(),
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", (chunk: Buffer) => (serverLog += chunk.toString()));
  server.stderr?.on("data", (chunk: Buffer) => (serverLog += chunk.toString()));

  const deadline = Date.now() + 120_000;
  for (;;) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) break;
    } catch {
      /* noch nicht da */
    }
    if (Date.now() > deadline) throw new Error(`Server startet nicht:\n${serverLog.slice(-2000)}`);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
});

afterAll(async () => {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        server?.kill("SIGKILL");
        resolve(null);
      }, 5000);
      server?.once("exit", () => {
        clearTimeout(timer);
        resolve(null);
      });
    });
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---- Prüfungen ---------------------------------------------------------------------------------

const SECTIONS = ["/posjete", "/dostupnost", "/poruke", "/fajlovi", "/dodaci", "/greske", "/ponude-i-racuni", "/odobrenja", "/izvjestaji", "/domeni", "/podesavanja"];
const SESSION_COOKIE = "apex_portal_session";

describe(`Panel über HTTP (${PROD ? "gebauter Server" : "Entwicklungsserver"})`, () => {
  let ana: Visitor;
  let marko: Visitor;
  const anaEmail = "ana-http@test-doo.example";
  const markoEmail = "marko-http@zweiter-test.example";
  const all: Visitor[] = [];

  it("Kopfzeilen: strenge CSP mit Nonce, kein Einbetten, noindex – auf Seiten und API", async () => {
    const guest = new Visitor();
    all.push(guest);
    const page = await guest.get("/prijava");
    expect(page.status).toBe(200);
    const csp = page.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    if (PROD) {
      expect(csp).not.toContain("unsafe-inline");
      expect(csp).not.toContain("unsafe-eval");
      // jedes Skript der Seite trägt den Nonce dieser Antwort
      const nonce = /'nonce-([^']+)'/.exec(csp)?.[1] ?? "";
      const scripts = [...page.body.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
      expect(scripts.length).toBeGreaterThan(0);
      for (const tag of scripts) expect(tag).toContain(`nonce="${nonce}"`);
      expect(page.body).not.toMatch(/\sstyle="/); // keine Inline-Styles
    }
    // ein neuer Nonce je Antwort
    expect((await guest.get("/prijava")).headers.get("content-security-policy")).not.toBe(csp);

    for (const reply of [page, await guest.get("/api/health"), await guest.get("/robots.txt")]) {
      expect(reply.headers.get("x-frame-options")).toBe("DENY");
      expect(reply.headers.get("x-content-type-options")).toBe("nosniff");
      expect(reply.headers.get("referrer-policy")).toBe("same-origin");
      expect(reply.headers.get("x-robots-tag")).toContain("noindex");
      expect(reply.headers.get("x-powered-by")).toBeNull();
    }
    expect(page.body).toMatch(/<meta name="robots" content="noindex[^"]*nofollow/);
    expect((await guest.get("/robots.txt")).body).toMatch(/Disallow: \//);
    const api = await guest.get("/api/health");
    expect(api.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(api.headers.get("cache-control")).toContain("no-store");
    expect(page.headers.get("cache-control")).toMatch(/no-store|no-cache/);
  });

  it("ohne Anmeldung: jede Seite hinter der Anmeldung leitet zur Anmeldung, die API antwortet 401", async () => {
    const guest = new Visitor();
    all.push(guest);
    for (const pathname of ["/", ...SECTIONS, "/projekti/a0000000-0000-4000-8000-000000000001"]) {
      const reply = await guest.get(pathname);
      expect(reply.status, pathname).toBe(307);
      expect(reply.location?.replace(base, "")).toBe("/prijava");
    }
    const me = await guest.get("/api/me");
    expect(me.status).toBe(401);
    expect(JSON.parse(me.body)).toEqual({ error: { code: "unauthorized" } });
    // erfundenes oder verformtes Cookie hilft nicht
    const fake = await guest.get("/", { cookie: `${SESSION_COOKIE}=${"A".repeat(43)}` });
    expect(fake.status).toBe(307);
  });

  it("ungültige, abgelaufene und fehlende Einladung: freundliche Seite ohne Formular", async () => {
    const guest = new Visitor();
    all.push(guest);
    const expired = await invitation("test", "abgelaufen-http@test-doo.example", -1000);
    for (const pathname of ["/registracija", `/registracija?t=${"x".repeat(43)}`, `/registracija?t=${expired}`, "/registracija?t=%3Cscript%3E"]) {
      const reply = await guest.get(pathname);
      expect(reply.status, pathname).toBe(200);
      expect(reply.body).not.toContain('name="passwordRepeat"');
      expect(text(reply.body)).toContain("Pozivnica ne važi");
      expect(text(reply.body)).toContain("ApexStack");
    }
  });

  it("Registrierung über die Einladung meldet an; das Cookie ist httpOnly, sameSite=lax, 30 Tage", async () => {
    const visitor = new Visitor();
    all.push(visitor);
    const token = await invitation("test", anaEmail);
    const page = await visitor.get(`/registracija?t=${token}`);
    expect(text(page.body)).toContain("Test d.o.o.");
    expect(page.body).toMatch(/<html[^>]*lang="sr-Latn-ME"/);

    // Fehler bleiben am Feld: zu kurz, ungleich
    const wrong = await visitor.submit(`/registracija?t=${token}`, 'name="passwordRepeat"', { name: "Ana Http", password: "kurz", passwordRepeat: "anders" }, { html: page.body });
    expect(wrong.status).toBe(200);
    expect(wrong.body).toContain('aria-invalid="true"');
    expect(text(wrong.body)).toContain("Lozinka mora imati najmanje 10 znakova.");
    expect(text(wrong.body)).toContain("Lozinke se ne poklapaju.");
    expect(visitor.cookie(SESSION_COOKIE)).toBeUndefined();

    const reply = await visitor.submit(`/registracija?t=${token}`, 'name="passwordRepeat"', { name: "Ana Http", password: PASSWORD, passwordRepeat: PASSWORD, email: "angreifer@evil.example" }, { html: page.body });
    expect(reply.status).toBe(303);
    const cookie = reply.setCookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\//i);
    expect(cookie).toMatch(/Max-Age=2592000/i);
    expect(cookie).not.toMatch(/;\s*Secure/i); // nur auf localhost ohne „secure“
    expect(visitor.cookie(SESSION_COOKIE)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    ana = visitor;

    const home = await ana.open("/");
    expect(home.status).toBe(200);
    expect(text(home.body)).toContain("Zdravo, Ana.");
    expect(text(home.body)).toContain("Web-sajt");
    expect(text(home.body)).toContain("Mobilna aplikacija");
    // die E-Mail aus dem Formular wurde ignoriert – es gilt die der Einladung
    expect(text(home.body)).toContain(anaEmail);
    expect(home.body).not.toContain("angreifer@evil.example");
    // die Einladung ist verbraucht
    expect((await new Visitor().get(`/registracija?t=${token}`)).body).not.toContain('name="passwordRepeat"');
  });

  it("jede Seite des Panels antwortet; die Sitzung wird bei jeder Seite verlängert", async () => {
    for (const pathname of ["/", ...SECTIONS]) {
      const reply = await ana.get(pathname);
      expect(reply.status, pathname).toBe(200);
      expect(reply.body).toContain("<h1");
      const renewed = reply.setCookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? "";
      expect(renewed, pathname).toMatch(/Max-Age=2592000/i);
    }
    const project = await ana.get("/projekti/a0000000-0000-4000-8000-000000000001");
    expect(project.status).toBe(200);
    expect(text(project.body)).toContain("Web-sajt");
    expect((await ana.get("/gibt-es-nicht")).status).toBe(404);
    expect((await ana.get("/projekti/gibt-es-nicht")).status).toBe(404);
    // Seiteninhalt als Datenstrom (so lädt der Browser beim Klicken nach)
    expect((await ana.get("/", { rsc: "1" })).status).toBe(200);
    expect((await ana.get("/posjete", { rsc: "1" })).status).toBe(200);

    const me = await ana.get("/api/me");
    expect(me.status).toBe(200);
    const body = JSON.parse(me.body) as { user: Record<string, unknown>; customer: Record<string, unknown>; features: Record<string, boolean> };
    expect(body.customer).toEqual({ number: "K-9001", name: "Test d.o.o." });
    expect(body.user).toEqual({ name: "Ana Http", email: anaEmail, language: "me" });
    expect(Object.keys(body).sort()).toEqual(["customer", "features", "user"]);
  });

  it("Rechtetrennung über HTTP: der zweite Kunde sieht nichts vom ersten", async () => {
    marko = await registerVisitor("zweiter", markoEmail);
    all.push(marko);
    const home = await marko.open("/");
    expect(home.body).toMatch(/<html[^>]*lang="de-DE"/); // Sprache des Kunden aus der Einladung
    const homeText = text(home.body);
    expect(homeText).toContain("Drugi Primjer d.o.o.");
    expect(homeText).toContain("Website");
    for (const foreign of ["Web-sajt", "Mobilna aplikacija", "test-doo.example", "K-9001", anaEmail]) {
      expect(home.body, foreign).not.toContain(foreign);
    }
    // fremdes Projekt: gibt es nicht
    expect((await marko.get("/projekti/a0000000-0000-4000-8000-000000000001")).status).toBe(404);
    expect((await marko.get("/projekti/a0000000-0000-4000-8000-000000000021")).status).toBe(200);
    // Bereiche, die dieser Kunde nicht hat: gibt es nicht – und stehen nicht in der Navigation
    for (const pathname of ["/izvjestaji", "/odobrenja"]) {
      expect((await marko.get(pathname)).status, pathname).toBe(404);
      expect(home.body).not.toContain(`href="${pathname}"`);
    }
    expect((await marko.get("/poruke")).status).toBe(200);
    expect(JSON.parse((await marko.get("/api/me")).body).customer).toEqual({ number: "K-9002", name: "Drugi Primjer d.o.o." });
    // eine Kunden-Angabe in der Adresse ändert nichts
    const tricked = await marko.get("/api/me?customer=K-9001&customerId=1&userId=1");
    expect(JSON.parse(tricked.body).customer.number).toBe("K-9002");
    // und Ana sieht weiter nur ihre Daten
    expect((await ana.open("/")).body).not.toContain("Drugi Primjer");
  });

  it("Herkunftsprüfung: Formulare und schreibende API-Aufrufe von fremden Seiten werden abgelehnt", async () => {
    const attacker = new Visitor();
    all.push(attacker);
    for (const origin of ["https://evil.example", "null", `http://127.0.0.1:${port + 1}`]) {
      const reply = await attacker.submit("/prijava", 'name="password"', { email: anaEmail, password: PASSWORD }, { origin });
      expect(reply.status, origin).not.toBe(303);
      expect(attacker.cookie(SESSION_COOKIE), origin).toBeUndefined();
    }
    // ohne Origin (kein Browser) ebenfalls nicht
    const bare = await attacker.submit("/prijava", 'name="password"', { email: anaEmail, password: PASSWORD }, { origin: null });
    expect(bare.status).not.toBe(303);
    expect(attacker.cookie(SESSION_COOKIE)).toBeUndefined();

    // Route-Handler: Abmelden von fremder Seite → 403, die Sitzung bleibt
    const foreign = await ana.request("POST", "/api/session/logout", { headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
    expect(JSON.parse(foreign.body)).toEqual({ error: { code: "forbidden" } });
    expect((await ana.get("/api/me")).status).toBe(200);
    // Sprache von fremder Seite umstellen: wirkt nicht
    await ana.submit("/", 'name="lang"', { lang: "de" }, { origin: "https://evil.example" });
    expect((await ana.open("/")).body).toMatch(/<html[^>]*lang="sr-Latn-ME"/);
  });

  // ---- Route-Handler der Bereiche zum Mitmachen: Herkunft und Rechtetrennung -------------------
  // Kunde A = Ana („Test d.o.o.“, alle Bereiche), Kunde B = Marko („Drugi Primjer d.o.o.“).

  const A_FILE = "f0000000-0000-4000-8000-000000000001";
  const B_FILE = "f0000000-0000-4000-8000-000000000021";
  const A_INVOICE = "2026-0042";
  const B_INVOICE = "2026-0038";
  const A_OFFER = "P-2026-0012";
  const A_APPROVAL = "90000000-0000-4000-8000-000000000001";
  const A_PROJECT = "a0000000-0000-4000-8000-000000000001";
  const B_PROJECT = "a0000000-0000-4000-8000-000000000021";
  const C_PROJECT = "a0000000-0000-4000-8000-000000000031";
  // Beispiele aus „Dodaci“ und „Prijava greške“: A hat je eine Anfrage bzw. Meldung in jedem Stand, B eine eigene
  const A_REQUEST_SENT = "Z-1004";
  const B_REQUEST = "Z-2001";
  const A_ISSUE_RESOLVED = "G-1002";
  const A_ISSUE_REPORTED = "G-1004";
  const B_ISSUE = "G-2001";

  const jsonHeaders = (origin: string | null, extra: Record<string, string> = {}) => {
    const headers: Record<string, string> = { "content-type": "application/json", ...extra };
    if (origin !== null) headers.origin = origin;
    return headers;
  };

  function upload(name: string, content: string, projectId?: string): FormData {
    const form = new FormData();
    form.append("file", new File([content], name, { type: "text/plain" }));
    if (projectId) form.append("projectId", projectId);
    return form;
  }

  /** Kennung und Stand jeder Karte einer Seite, z. B. „Z-1004:sent“ (Anfragen) bzw. „G-1002:resolved“ (Meldungen). */
  function statuses(html: string, kind: "request" | "issue"): string[] {
    return [...html.matchAll(new RegExp(`data-${kind}="([^"]+)" data-status="([^"]+)"`, "g"))].map((m) => `${m[1]}:${m[2]}`);
  }

  async function chatIds(visitor: Visitor): Promise<string[]> {
    const reply = await visitor.get("/api/chat/messages");
    expect(reply.status).toBe(200);
    return (JSON.parse(reply.body) as { items: Array<{ id: string }> }).items.map((m) => m.id);
  }

  it("schreibende Route-Handler ohne passende Herkunft: 403 und keine Wirkung", async () => {
    const before = await chatIds(ana);
    const filesBefore = text((await ana.get("/fajlovi")).body);
    const requestsBefore = statuses((await ana.get("/dodaci")).body, "request");
    const issuesBefore = statuses((await ana.get("/greske")).body, "issue");
    const writes: Array<{ path: string; body: () => BodyInit; json: boolean }> = [
      { path: "/api/requests", body: () => JSON.stringify({ projectId: A_PROJECT, codes: ["extra-page"], note: "von fremder Seite" }), json: true },
      { path: `/api/requests/${A_REQUEST_SENT}/withdraw`, body: () => "{}", json: true },
      { path: "/api/issues", body: () => JSON.stringify({ projectId: A_PROJECT, title: "von fremder Seite", description: "Das kommt von einer fremden Seite.", severity: "minor" }), json: true },
      { path: `/api/issues/${A_ISSUE_RESOLVED}/reopen`, body: () => JSON.stringify({ comment: "von fremder Seite" }), json: true },
      { path: "/api/chat/messages", body: () => JSON.stringify({ text: "von fremder Seite" }), json: true },
      { path: "/api/chat/read", body: () => JSON.stringify({ upTo: "1002" }), json: true },
      { path: "/api/files", body: () => upload("fremd.txt", "von fremder Seite"), json: false },
      { path: `/api/offers/${A_OFFER}/accept`, body: () => "", json: true },
      { path: `/api/approvals/${A_APPROVAL}/respond`, body: () => JSON.stringify({ decision: "approve" }), json: true },
      { path: "/api/session/logout", body: () => "", json: false },
    ];
    for (const write of writes) {
      for (const origin of ["https://evil.example", "null", `http://127.0.0.1:${port + 1}`, null]) {
        const headers: Record<string, string> = write.json ? jsonHeaders(origin) : origin === null ? {} : { origin };
        const reply = await ana.request("POST", write.path, { body: write.body(), headers });
        expect(reply.status, `${write.path} ${origin}`).toBe(403);
        expect(JSON.parse(reply.body), write.path).toEqual({ error: { code: "forbidden" } });
      }
    }
    // nichts ist passiert: keine Nachricht, keine Datei, Angebot und Freigabe offen, Sitzung da
    expect(await chatIds(ana)).toEqual(before);
    expect(text((await ana.get("/fajlovi")).body)).toEqual(filesBefore);
    expect(text((await ana.get("/fajlovi")).body)).not.toContain("fremd.txt");
    expect((await ana.get("/api/me")).status).toBe(200);
    const offers = text((await ana.get("/ponude-i-racuni")).body);
    expect(offers).toContain(A_OFFER);
    expect(offers).toContain("Prihvati ponudu");
    expect(text((await ana.get("/odobrenja")).body)).toContain("Odobri");
    // keine Anfrage und keine Meldung dazugekommen, keine zurückgezogen oder wieder geöffnet
    const requestsAfter = await ana.get("/dodaci");
    const issuesAfter = await ana.get("/greske");
    expect(statuses(requestsAfter.body, "request")).toEqual(requestsBefore);
    expect(statuses(issuesAfter.body, "issue")).toEqual(issuesBefore);
    expect(requestsBefore).toContain(`${A_REQUEST_SENT}:sent`);
    expect(issuesBefore).toContain(`${A_ISSUE_RESOLVED}:resolved`);
    expect(requestsAfter.body + issuesAfter.body).not.toContain("von fremder Seite");
  });

  it("Rechtetrennung der Route-Handler: mit Kennungen und Nummern des anderen Kunden nie Daten, nie Wirkung", async () => {
    const same = { origin: base };
    // eigene Dateien und PDFs gehen …
    expect((await ana.get(`/api/files/${A_FILE}/download`)).status).toBe(200);
    expect((await marko.get(`/api/files/${B_FILE}/download`)).status).toBe(200);
    expect((await ana.get(`/api/invoices/${A_INVOICE}/pdf`)).status).toBe(200);
    expect((await marko.get(`/api/invoices/${B_INVOICE}/pdf`)).status).toBe(200);
    expect((await ana.get(`/api/offers/${A_OFFER}/pdf`)).status).toBe(200);
    const month = /\/api\/reports\/(\d{4}-\d{2})\/pdf/.exec((await ana.get("/izvjestaji")).body)?.[1];
    expect(month).toBeTruthy();
    expect((await ana.get(`/api/reports/${month}/pdf?lang=me`)).status).toBe(200);

    // … fremde nie – in beide Richtungen, und die Antwort verrät nichts
    const foreign: Array<[Visitor, string]> = [
      [ana, `/api/files/${B_FILE}/download`],
      [marko, `/api/files/${A_FILE}/download`],
      [ana, `/api/invoices/${B_INVOICE}/pdf`],
      [marko, `/api/invoices/${A_INVOICE}/pdf`],
      [marko, `/api/offers/${A_OFFER}/pdf`],
      [marko, `/api/reports/${month}/pdf?lang=me`],
      [ana, "/api/offers/P-2026-9999/pdf"],
      [ana, "/api/files/f0000000-0000-4000-8000-000000000099/download"],
    ];
    for (const [visitor, pathname] of foreign) {
      const reply = await visitor.get(pathname);
      expect(reply.status, pathname).toBe(404);
      expect(JSON.parse(reply.body), pathname).toEqual({ error: { code: "not_found" } });
      expect(reply.headers.get("content-disposition"), pathname).toBeNull();
    }

    // Angebot annehmen und Freigabe erteilen mit der Nummer bzw. Kennung von A: 404 – ohne Wirkung
    const accept = await marko.request("POST", `/api/offers/${A_OFFER}/accept`, { headers: jsonHeaders(base) });
    expect(accept.status).toBe(404);
    const respond = await marko.request("POST", `/api/approvals/${A_APPROVAL}/respond`, {
      headers: jsonHeaders(base),
      body: JSON.stringify({ decision: "approve" }),
    });
    expect(respond.status).toBe(404);
    expect((await ana.request("POST", "/api/offers/P-2026-9999/accept", { headers: jsonHeaders(base) })).status).toBe(404);

    // Chat: B kann weder mit A's Datei senden noch A's Nachrichten sehen oder als gelesen melden
    const anaUnread = JSON.parse((await ana.get("/api/chat/unread")).body).unread as number;
    const withForeignFile = await marko.request("POST", "/api/chat/messages", {
      headers: jsonHeaders(base, { "idempotency-key": `rechte-${randomBytes(6).toString("hex")}` }),
      body: JSON.stringify({ text: "mit fremder Datei", fileIds: [A_FILE] }),
    });
    expect(withForeignFile.status).toBe(400);
    const markoIds = await chatIds(marko);
    const anaIds = await chatIds(ana);
    expect(markoIds.some((id) => anaIds.includes(id))).toBe(false);
    const older = await marko.get(`/api/chat/messages?before=${anaIds[0] ?? "1003"}`);
    expect(older.status).toBe(200);
    for (const id of anaIds) expect(older.body).not.toContain(`"id":"${id}"`);
    const updates = await marko.get("/api/chat/updates?after=1000");
    for (const id of anaIds) expect(updates.body).not.toContain(`"id":"${id}"`);
    expect(updates.body).not.toContain("Test d.o.o.");
    await marko.request("POST", "/api/chat/read", { headers: jsonHeaders(base), body: JSON.stringify({ upTo: "1002" }) });
    expect(JSON.parse((await ana.get("/api/chat/unread")).body).unread).toBe(anaUnread);
    expect(text((await ana.get("/poruke")).body)).not.toContain("mit fremder Datei");

    // Hochladen in ein fremdes Projekt: 400, nichts gespeichert; ins eigene: 201
    const intoForeign = await ana.request("POST", "/api/files", { headers: same, body: upload("rechte-fremd.txt", "x", B_PROJECT) });
    expect(intoForeign.status).toBe(400);
    expect(text((await marko.get("/fajlovi")).body)).not.toContain("rechte-fremd.txt");
    expect(text((await ana.get("/fajlovi")).body)).not.toContain("rechte-fremd.txt");
    const intoOwn = await ana.request("POST", "/api/files", { headers: same, body: upload("rechte-eigen.txt", "Inhalt", A_PROJECT) });
    expect(intoOwn.status).toBe(201);
    const ownId = (JSON.parse(intoOwn.body) as { id: string }).id;
    expect((await marko.get(`/api/files/${ownId}/download`)).status).toBe(404);
    expect(text((await marko.get("/fajlovi")).body)).not.toContain("rechte-eigen.txt");

    // A's Angebot und Freigabe sind noch offen: A selbst kann sie jetzt beantworten – genau einmal
    const mine = await ana.request("POST", `/api/offers/${A_OFFER}/accept`, { headers: jsonHeaders(base) });
    expect(mine.status).toBe(200);
    expect(JSON.parse(mine.body)).toMatchObject({ number: A_OFFER, status: "accepted", acceptedBy: "Ana Http" });
    expect((await ana.request("POST", `/api/offers/${A_OFFER}/accept`, { headers: jsonHeaders(base) })).status).toBe(409);
    const noComment = await ana.request("POST", `/api/approvals/${A_APPROVAL}/respond`, {
      headers: jsonHeaders(base),
      body: JSON.stringify({ decision: "changes", comment: "  " }),
    });
    expect(noComment.status).toBe(400);
    const changes = await ana.request("POST", `/api/approvals/${A_APPROVAL}/respond`, {
      headers: jsonHeaders(base),
      body: JSON.stringify({ decision: "changes", comment: "Molim veći logo." }),
    });
    expect(changes.status).toBe(200);
    expect(JSON.parse(changes.body)).toMatchObject({ status: "changes_requested", comment: "Molim veći logo." });
    const again = await ana.request("POST", `/api/approvals/${A_APPROVAL}/respond`, {
      headers: jsonHeaders(base),
      body: JSON.stringify({ decision: "approve" }),
    });
    expect(again.status).toBe(409);
  });

  // ---- „Dodaci“: Zusätze und Änderungen anfragen ---------------------------------------------

  it("Dodaci: Anfrage anlegen (201) – sie steht auf der Seite; ungültige Eingaben 400; Fremdes 404", async () => {
    const page = await ana.get("/dodaci");
    expect(page.status).toBe(200);
    const pageText = text(page.body);
    expect(pageText).toContain("Dodaci i izmjene");
    expect(pageText).toContain("Tvoji zahtjevi");
    // der Katalog nennt keine Preise
    expect(pageText).toContain("QR jelovnik");
    expect(pageText).not.toMatch(/\+\s?\d+\s?€|\d+\s?€\s?\/\s?(stranica|sat)/);
    expect(page.body).toContain('href="/dodaci"'); // in der Navigation
    const before = statuses(page.body, "request");
    expect(before).toContain(`${A_REQUEST_SENT}:sent`);

    const created = await ana.request("POST", "/api/requests", {
      headers: jsonHeaders(base, { "idempotency-key": `dodaci-${randomBytes(6).toString("hex")}` }),
      body: JSON.stringify({ projectId: A_PROJECT, codes: ["extra-page", "copywriting"], note: "Stranica „O nama“ sa tekstom.", fileIds: [A_FILE] }),
    });
    expect(created.status).toBe(201);
    const request = JSON.parse(created.body) as { id: string; status: string; items: Array<{ code: string; title: string }>; createdBy: string; files: unknown[] };
    expect(request).toMatchObject({ status: "sent", createdBy: "Ana Http", items: [{ code: "extra-page", title: "Dodatna podstranica" }, { code: "copywriting", title: "Pisanje tekstova" }] });
    expect(request.files).toHaveLength(1);

    // erscheint in der Liste – oben, im Stand „sent“, mit Text und Knopf zum Zurückziehen
    const after = await ana.get("/dodaci");
    expect(statuses(after.body, "request")).toEqual([`${request.id}:sent`, ...before]);
    expect(text(after.body)).toContain("Stranica „O nama“ sa tekstom.");
    expect(after.body).toContain(`data-withdraw-request="${request.id}"`);
    // der andere Kunde sieht sie nicht
    const foreignPage = await marko.get("/dodaci");
    expect(foreignPage.status).toBe(200);
    expect(statuses(foreignPage.body, "request")).toEqual([`${B_REQUEST}:sent`]);
    expect(foreignPage.body).not.toContain(request.id);
    expect(foreignPage.body).not.toContain("O nama");

    // ungültige Eingaben: 400
    const bad = [
      { projectId: A_PROJECT, codes: [] },
      { projectId: A_PROJECT, codes: ["gibt-es-nicht"] },
      { projectId: A_PROJECT, codes: ["other"] }, // „Nešto drugo“ ohne Beschreibung
      { projectId: A_PROJECT, codes: ["app-language"] }, // App-Eintrag für eine Website
      { projectId: A_PROJECT, codes: ["extra-page"], note: "x".repeat(2001) },
      { projectId: A_PROJECT, codes: ["extra-page"], fileIds: Array.from({ length: 11 }, (_, i) => `datei-${i}`) },
      { codes: ["extra-page"] },
    ];
    for (const body of bad) {
      const reply = await ana.request("POST", "/api/requests", { headers: jsonHeaders(base), body: JSON.stringify(body) });
      expect(reply.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(JSON.parse(reply.body).error.code).toBe("invalid");
    }

    // fremdes Projekt, fremde Datei, fremde Anfrage: 404 – in beide Richtungen
    const foreign: Array<[Visitor, string, unknown]> = [
      [ana, "/api/requests", { projectId: B_PROJECT, codes: ["extra-page"] }],
      [marko, "/api/requests", { projectId: A_PROJECT, codes: ["extra-page"] }],
      [ana, "/api/requests", { projectId: A_PROJECT, codes: ["extra-page"], fileIds: [B_FILE] }],
      [marko, "/api/requests", { projectId: B_PROJECT, codes: ["extra-page"], fileIds: [A_FILE] }],
      [marko, `/api/requests/${request.id}/withdraw`, {}],
      [marko, `/api/requests/${A_REQUEST_SENT}/withdraw`, {}],
      [ana, `/api/requests/${B_REQUEST}/withdraw`, {}],
      [ana, "/api/requests/Z-0000/withdraw", {}],
    ];
    for (const [visitor, pathname, body] of foreign) {
      const reply = await visitor.request("POST", pathname, { headers: jsonHeaders(base), body: JSON.stringify(body) });
      expect(reply.status, `${pathname} ${JSON.stringify(body)}`).toBe(404);
      expect(JSON.parse(reply.body)).toEqual({ error: { code: "not_found" } });
    }
    expect(statuses((await ana.get("/dodaci")).body, "request")).toEqual([`${request.id}:sent`, ...before]);
    expect(statuses((await marko.get("/dodaci")).body, "request")).toEqual([`${B_REQUEST}:sent`]);

    // ohne Sitzung: 401
    const guest = new Visitor();
    all.push(guest);
    expect((await guest.request("POST", "/api/requests", { headers: jsonHeaders(base), body: JSON.stringify({ projectId: A_PROJECT, codes: ["extra-page"] }) })).status).toBe(401);
    expect((await guest.request("POST", `/api/requests/${request.id}/withdraw`, { headers: jsonHeaders(base), body: "{}" })).status).toBe(401);

    // zurückziehen: 200, dann 409
    const withdrawn = await ana.request("POST", `/api/requests/${request.id}/withdraw`, { headers: jsonHeaders(base), body: "{}" });
    expect(withdrawn.status).toBe(200);
    expect(JSON.parse(withdrawn.body)).toMatchObject({ id: request.id, status: "closed" });
    const twice = await ana.request("POST", `/api/requests/${request.id}/withdraw`, { headers: jsonHeaders(base), body: "{}" });
    expect(twice.status).toBe(409);
    expect(JSON.parse(twice.body)).toEqual({ error: { code: "conflict" } });
    const closed = await ana.get("/dodaci");
    expect(statuses(closed.body, "request")).toContain(`${request.id}:closed`);
    expect(closed.body).not.toContain(`data-withdraw-request="${request.id}"`);
  });

  it("Dodaci: Angebot annehmen – noch keine Rechnung; nach Leos Bestätigung liegt sie unter „Ponude i računi“", async () => {
    /** Karte einer Anfrage auf der Seite (bis zur nächsten Karte) */
    const card = (html: string, id: string) => new RegExp(`data-request="${id}"[\\s\\S]*?(?=data-request="|$)`).exec(html)?.[0] ?? "";
    const invoiceNumbers = (html: string) => [...html.matchAll(/data-invoice="([^"]+)"/g)].map((m) => m[1]);

    // Beispiel „angenommen, Rechnung steht noch aus“: Schritt 3 erledigt, „Račun“ offen, kein PDF-Link
    const start = await ana.get("/dodaci");
    expect(statuses(start.body, "request")).toContain("Z-1005:accepted");
    const pendingCard = card(start.body, "Z-1005");
    expect(text(pendingCard)).toContain("Račun stiže čim ga potvrdimo");
    expect(pendingCard).not.toContain("data-request-invoice");
    expect([...pendingCard.matchAll(/data-state="(\w+)"/g)].map((m) => m[1])).toEqual(["done", "done", "done", "open"]);
    // die Einleitung verspricht keine Rechnung „sofort“
    expect(text(start.body)).toContain("kad je prihvatiš, račun ti stiže u profil");

    const created = await ana.request("POST", "/api/requests", { headers: jsonHeaders(base), body: JSON.stringify({ projectId: A_PROJECT, codes: ["qr-menu"], note: "Jelovnik na dva jezika." }) });
    expect(created.status).toBe(201);
    const requestId = (JSON.parse(created.body) as { id: string }).id;

    // Leo schickt im Control Center ein Angebot (hier: Werkzeug der Beispieldaten)
    const { createMockOffer, confirmMockInvoice } = await mockTools();
    const { offer } = createMockOffer(requestId, 29_000, { title: "QR jelovnik" });

    // ohne Wartezeit auf der Seite: Stand, Betrag, PDF und der Knopf zum Annehmen in der Karte der Anfrage
    const offered = await ana.get("/dodaci");
    expect(statuses(offered.body, "request")).toContain(`${requestId}:offered`);
    expect(offered.body).toContain(`data-request-offer="${offer.number}"`);
    expect(offered.body).toContain(`data-accept-offer="${offer.number}"`);
    expect(offered.body).toContain(`/api/offers/${offer.number}/pdf`);
    expect(text(offered.body)).toMatch(/290,00\s?€/);
    expect((await ana.get(`/api/offers/${offer.number}/pdf`)).status).toBe(200);
    // zurückziehen geht jetzt nicht mehr; der andere Kunde kommt nicht heran
    expect((await ana.request("POST", `/api/requests/${requestId}/withdraw`, { headers: jsonHeaders(base), body: "{}" })).status).toBe(409);
    expect((await marko.get(`/api/offers/${offer.number}/pdf`)).status).toBe(404);
    expect((await marko.request("POST", `/api/offers/${offer.number}/accept`, { headers: jsonHeaders(base) })).status).toBe(404);

    // annehmen: die Antwort nennt KEINE Rechnung, und in der Liste der Rechnungen kommt keine dazu
    const invoicesBefore = invoiceNumbers((await ana.get("/ponude-i-racuni")).body);
    const accepted = await ana.request("POST", `/api/offers/${offer.number}/accept`, { headers: jsonHeaders(base) });
    expect(accepted.status).toBe(200);
    expect(JSON.parse(accepted.body)).toMatchObject({ number: offer.number, status: "accepted", invoiceNumber: null });
    expect(invoiceNumbers((await ana.get("/ponude-i-racuni")).body)).toEqual(invoicesBefore);

    // die Anfrage ist angenommen: Schritt 3 erledigt, „Račun“ noch offen, Hinweis statt PDF-Link
    const waiting = await ana.get("/dodaci");
    expect(statuses(waiting.body, "request")).toContain(`${requestId}:accepted`);
    const waitingCard = card(waiting.body, requestId);
    expect(text(waitingCard)).toContain("Račun stiže čim ga potvrdimo");
    expect(waitingCard).not.toContain("data-request-invoice");
    expect(waitingCard).not.toContain(`data-accept-offer="${offer.number}"`);
    expect([...waitingCard.matchAll(/data-state="(\w+)"/g)].map((m) => m[1])).toEqual(["done", "done", "done", "open"]);
    // einmalig
    expect((await ana.request("POST", `/api/offers/${offer.number}/accept`, { headers: jsonHeaders(base) })).status).toBe(409);

    // Leo bestätigt die Rechnung in der App (hier: Werkzeug der Beispieldaten) – erst jetzt gibt es sie
    const { invoice } = confirmMockInvoice(requestId);
    expect(invoice.number).toMatch(/^\d{4}-\d+$/);
    expect(invoicesBefore).not.toContain(invoice.number);

    // sie steht ohne Wartezeit in der Liste und lässt sich herunterladen – nur für diesen Kunden
    const billing = await ana.get("/ponude-i-racuni");
    expect(invoiceNumbers(billing.body)).toEqual([invoice.number, ...invoicesBefore]);
    expect(text(billing.body)).toContain(invoice.number);
    const pdf = await ana.get(`/api/invoices/${invoice.number}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect((await marko.get(`/api/invoices/${invoice.number}/pdf`)).status).toBe(404);
    expect((await marko.get("/ponude-i-racuni")).body).not.toContain(invoice.number);

    // die Karte der Anfrage zeigt jetzt auf die Rechnung: alle vier Schritte erledigt, „Račun (PDF)“
    const done = await ana.get("/dodaci");
    const doneCard = card(done.body, requestId);
    expect(doneCard).toContain(`data-request-invoice="${invoice.number}"`);
    expect(text(doneCard)).toContain(`Račun ${invoice.number}`);
    expect(text(doneCard)).not.toContain("čim ga potvrdimo");
    expect([...doneCard.matchAll(/data-state="(\w+)"/g)].map((m) => m[1])).toEqual(["done", "done", "done", "done"]);
    // eine zweite Bestätigung gibt es nicht
    expect(() => confirmMockInvoice(requestId)).toThrow(/hat schon die Rechnung/);
  });

  // ---- „Prijava greške“: Fehler melden mit Stand ---------------------------------------------

  it("Prijava greške: melden (201) – sie steht auf der Seite; ungültige Eingaben 400; Fremdes 404; „Još ne radi“ 200, sonst 409", async () => {
    const page = await ana.get("/greske");
    expect(page.status).toBe(200);
    const pageText = text(page.body);
    expect(pageText).toContain("Prijava greške");
    expect(pageText).toContain("Tvoje prijave");
    // kein Wort über Angebot, Rechnung oder Kosten im Inhalt der Seite
    const main = text(/<main\b[\s\S]*<\/main>/.exec(page.body)?.[0] ?? "");
    expect(main).toContain("Tvoje prijave");
    expect(main).not.toMatch(/ponud|račun|cijen|€/i);
    expect(page.body).toContain('href="/greske"');
    const before = statuses(page.body, "issue");
    expect(before).toEqual([`${A_ISSUE_REPORTED}:reported`, "G-1003:in_progress", `${A_ISSUE_RESOLVED}:resolved`, "G-1001:rejected"]);
    // „Još ne radi“ nur bei „behoben“ und „kein Fehler“
    expect([...page.body.matchAll(/data-reopen-issue="([^"]+)"/g)].map((m) => m[1])).toEqual([A_ISSUE_RESOLVED, "G-1001"]);

    const created = await ana.request("POST", "/api/issues", {
      headers: jsonHeaders(base, { "idempotency-key": `greska-${randomBytes(6).toString("hex")}` }),
      body: JSON.stringify({ projectId: A_PROJECT, title: "Dugme za rezervaciju ne reaguje", description: "Klik na dugme ne radi ništa. Trebalo bi da otvori formu.", where: "https://test-doo.example/rezervacije", severity: "blocking", fileIds: [A_FILE] }),
    });
    expect(created.status).toBe(201);
    const issue = JSON.parse(created.body) as { id: string; status: string; createdBy: string; severity: string; reply: string | null };
    expect(issue).toMatchObject({ status: "reported", createdBy: "Ana Http", severity: "blocking", reply: null });

    const after = await ana.get("/greske");
    expect(statuses(after.body, "issue")).toEqual([`${issue.id}:reported`, ...before]);
    expect(text(after.body)).toContain("Dugme za rezervaciju ne reaguje");
    // der andere Kunde sieht sie nicht
    const foreignPage = await marko.get("/greske");
    expect(foreignPage.status).toBe(200);
    expect(statuses(foreignPage.body, "issue")).toEqual([`${B_ISSUE}:reported`]);
    expect(foreignPage.body).not.toContain("rezervaciju");

    // ungültige Eingaben: 400
    const ok = { projectId: A_PROJECT, title: "Dugme ne radi", description: "Klik na dugme ne radi ništa.", severity: "minor" };
    const bad = [
      { ...ok, title: "ab" },
      { ...ok, title: "x".repeat(121) },
      { ...ok, description: "zu kurz" },
      { ...ok, description: "x".repeat(4001) },
      { ...ok, where: "x".repeat(301) },
      { ...ok, severity: "critical" },
      { ...ok, severity: undefined },
      { ...ok, fileIds: Array.from({ length: 11 }, (_, i) => `datei-${i}`) },
      { ...ok, projectId: undefined },
    ];
    for (const body of bad) {
      const reply = await ana.request("POST", "/api/issues", { headers: jsonHeaders(base), body: JSON.stringify(body) });
      expect(reply.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(JSON.parse(reply.body).error.code).toBe("invalid");
    }

    // B's Meldung ist behoben – damit „fremd“ nicht am Stand scheitert, sondern an der Trennung
    const { setMockIssueStatus } = await mockTools();
    setMockIssueStatus(B_ISSUE, "resolved", "Behoben.");

    // fremdes Projekt, fremde Datei, fremde Meldung: 404 – in beide Richtungen
    const foreign: Array<[Visitor, string, unknown]> = [
      [ana, "/api/issues", { ...ok, projectId: B_PROJECT }],
      [marko, "/api/issues", { ...ok, projectId: A_PROJECT }],
      [ana, "/api/issues", { ...ok, fileIds: [B_FILE] }],
      [marko, "/api/issues", { ...ok, projectId: B_PROJECT, fileIds: [A_FILE] }],
      [marko, `/api/issues/${A_ISSUE_RESOLVED}/reopen`, { comment: "geht noch nicht" }],
      [ana, `/api/issues/${B_ISSUE}/reopen`, { comment: "i dalje ne radi" }],
      [ana, "/api/issues/G-0000/reopen", { comment: "i dalje ne radi" }],
    ];
    for (const [visitor, pathname, body] of foreign) {
      const reply = await visitor.request("POST", pathname, { headers: jsonHeaders(base), body: JSON.stringify(body) });
      expect(reply.status, `${pathname} ${JSON.stringify(body).slice(0, 60)}`).toBe(404);
      expect(JSON.parse(reply.body)).toEqual({ error: { code: "not_found" } });
    }
    expect(statuses((await marko.get("/greske")).body, "issue")).toEqual([`${B_ISSUE}:resolved`]);
    expect(statuses((await ana.get("/greske")).body, "issue")).toEqual([`${issue.id}:reported`, ...before]);

    // ohne Sitzung: 401
    const guest = new Visitor();
    all.push(guest);
    expect((await guest.request("POST", "/api/issues", { headers: jsonHeaders(base), body: JSON.stringify(ok) })).status).toBe(401);
    expect((await guest.request("POST", `/api/issues/${A_ISSUE_RESOLVED}/reopen`, { headers: jsonHeaders(base), body: JSON.stringify({ comment: "i dalje ne radi" }) })).status).toBe(401);

    // wieder öffnen: aus „gemeldet“ 409, ohne Kommentar 400, aus „behoben“ 200 – danach 409
    const reopen = (id: string, comment?: string) =>
      ana.request("POST", `/api/issues/${id}/reopen`, { headers: jsonHeaders(base), body: JSON.stringify(comment === undefined ? {} : { comment }) });
    expect((await reopen(issue.id, "I dalje ne radi.")).status).toBe(409);
    expect((await reopen(A_ISSUE_RESOLVED)).status).toBe(400);
    expect((await reopen(A_ISSUE_RESOLVED, "ne")).status).toBe(400);
    const reopened = await reopen(A_ISSUE_RESOLVED, "Galerija je i dalje spora.");
    expect(reopened.status).toBe(200);
    expect(JSON.parse(reopened.body)).toMatchObject({ id: A_ISSUE_RESOLVED, status: "reported", reply: null, resolvedAt: null });
    const twice = await reopen(A_ISSUE_RESOLVED, "Galerija je i dalje spora.");
    expect(twice.status).toBe(409);
    expect(JSON.parse(twice.body)).toEqual({ error: { code: "conflict" } });

    // Leo setzt den Stand: der Kunde sieht ihn ohne Wartezeit – mit Antwort und dem Knopf „Još ne radi“
    setMockIssueStatus(issue.id, "in_progress", "Gledamo.");
    const working = await ana.get("/greske");
    expect(statuses(working.body, "issue")).toContain(`${issue.id}:in_progress`);
    expect(text(working.body)).toContain("Gledamo.");
    expect(working.body).not.toContain(`data-reopen-issue="${issue.id}"`);
    setMockIssueStatus(issue.id, "resolved", "Popravljeno.");
    const resolved = await ana.get("/greske");
    expect(statuses(resolved.body, "issue")).toContain(`${issue.id}:resolved`);
    expect(resolved.body).toContain(`data-reopen-issue="${issue.id}"`);
    // die eigene Meldung von B geht ebenfalls
    const own = await marko.request("POST", `/api/issues/${B_ISSUE}/reopen`, { headers: jsonHeaders(base), body: JSON.stringify({ comment: "Geht am Handy noch nicht." }) });
    expect(own.status).toBe(200);
  });

  it("ohne die Bereiche (features aus): Seiten und Adressen gibt es nicht – und sie stehen nicht in der Navigation", async () => {
    const jelena = await registerVisitor("dritter", "jelena-http@treci-primjer.example");
    all.push(jelena);
    const home = await jelena.open("/");
    expect(home.status).toBe(200);
    for (const pathname of ["/dodaci", "/greske"]) {
      expect((await jelena.get(pathname)).status, pathname).toBe(404);
      expect(home.body).not.toContain(`href="${pathname}"`);
    }
    const posts: Array<[string, unknown]> = [
      ["/api/requests", { projectId: C_PROJECT, codes: ["extra-page"] }],
      [`/api/requests/${A_REQUEST_SENT}/withdraw`, {}],
      ["/api/issues", { projectId: C_PROJECT, title: "Dugme ne radi", description: "Klik na dugme ne radi ništa.", severity: "minor" }],
      [`/api/issues/${A_ISSUE_RESOLVED}/reopen`, { comment: "i dalje ne radi" }],
    ];
    for (const [pathname, body] of posts) {
      const reply = await jelena.request("POST", pathname, { headers: jsonHeaders(base), body: JSON.stringify(body) });
      expect(reply.status, pathname).toBe(404);
      expect(JSON.parse(reply.body)).toEqual({ error: { code: "not_found" } });
    }
  });

  it("Sprachwechsel bleibt auf der Seite und gilt danach überall", async () => {
    const reply = await ana.submit("/posjete", 'name="lang"', { lang: "de" });
    expect(reply.status).toBe(303);
    expect(reply.location?.replace(base, "")).toBe("/posjete");
    const page = await ana.open("/posjete");
    expect(page.body).toMatch(/<html[^>]*lang="de-DE"/);
    expect(text(page.body)).toContain("Besuche");
    await ana.submit("/posjete", 'name="lang"', { lang: "xx" }); // unbekannte Sprache: bleibt
    expect((await ana.open("/")).body).toMatch(/<html[^>]*lang="de-DE"/);
    await ana.submit("/", 'name="lang"', { lang: "me" });
    expect((await ana.open("/")).body).toMatch(/<html[^>]*lang="sr-Latn-ME"/);
  });

  it("Abmelden beendet die Sitzung; falsches Passwort: gleiche Meldung wie unbekannte E-Mail, dann Sperre", async () => {
    const old = ana.cookie(SESSION_COOKIE) ?? "";
    const out = await ana.submit("/", "Odjavi se", {}); // das Formular im Benutzer-Menü
    expect(out.status).toBe(303);
    expect(out.location?.replace(base, "")).toBe("/prijava?stanje=odjava");
    expect(ana.cookie(SESSION_COOKIE)).toBeUndefined();
    // das alte Token ist auch auf dem Server tot
    expect((await new Visitor().get("/", { cookie: `${SESSION_COOKIE}=${old}` })).status).toBe(307);
    expect(text((await ana.get("/prijava?stanje=odjava")).body)).toContain("Odjava je uspjela.");

    const wrong = await ana.submit("/prijava", 'name="password"', { email: anaEmail, password: "pogresna-lozinka" });
    const unknown = await ana.submit("/prijava", 'name="password"', { email: "niko@test-doo.example", password: "pogresna-lozinka" });
    expect(wrong.status).toBe(200);
    expect(text(wrong.body)).toContain("E-mail ili lozinka nijesu tačni.");
    expect(text(unknown.body)).toContain("E-mail ili lozinka nijesu tačni.");
    expect(wrong.body).not.toContain("pogresna-lozinka"); // das Passwort kommt nie zurück
    expect(wrong.body).toContain(`value="${anaEmail}"`); // die E-Mail bleibt stehen

    let last = wrong;
    for (let i = 0; i < 4; i++) last = await ana.submit("/prijava", 'name="password"', { email: anaEmail, password: "pogresna-lozinka" });
    expect(text(last.body)).toContain("Previše neuspjelih pokušaja");
    const locked = await ana.submit("/prijava", 'name="password"', { email: anaEmail, password: PASSWORD });
    expect(locked.status).toBe(200);
    expect(text(locked.body)).toContain("Previše neuspjelih pokušaja");
    expect(ana.cookie(SESSION_COOKIE)).toBeUndefined();
  });

  it("Passwort vergessen → Mail im Postausgang → neues Passwort → Anmelden", async () => {
    const outbox = path.join(dir, "outbox");
    const unknown = await ana.submit("/lozinka/zaboravljena", 'name="email"', { email: "niko@test-doo.example" });
    const known = await ana.submit("/lozinka/zaboravljena", 'name="email"', { email: anaEmail });
    // dieselbe Antwort – ob es das Konto gibt, verrät die Seite nicht
    expect(text(known.body)).toContain("Provjeri e-mail");
    expect(text(unknown.body)).toContain("Provjeri e-mail");
    expect(text(known.body).replace(anaEmail, "")).toBe(text(unknown.body).replace("niko@test-doo.example", ""));

    const mails = fs.readdirSync(outbox).filter((f) => f.endsWith(".eml"));
    expect(mails).toHaveLength(1);
    const mail = fs.readFileSync(path.join(outbox, mails[0] ?? ""), "utf8");
    expect(mail).toContain(`To: <${anaEmail}>`);
    const link = new RegExp(`${base.replace(/[.]/g, "\\.")}(/lozinka/nova\\?t=[A-Za-z0-9_-]{43})`).exec(mail)?.[1] ?? "";
    expect(link).not.toBe("");

    expect(text((await ana.get("/lozinka/nova?t=" + "y".repeat(43))).body)).toContain("Link ne važi");
    const page = await ana.get(link);
    expect(page.body).toContain('name="passwordRepeat"');
    const done = await ana.submit(link, 'name="passwordRepeat"', { password: NEW_PASSWORD, passwordRepeat: NEW_PASSWORD }, { html: page.body });
    expect(done.status).toBe(303);
    expect(done.location?.replace(base, "")).toBe("/prijava?stanje=lozinka");
    // einmalig
    expect((await ana.get(link)).body).not.toContain('name="passwordRepeat"');
    const again = await ana.submit(link, 'name="passwordRepeat"', { password: "noch-ein-passwort-2026", passwordRepeat: "noch-ein-passwort-2026" }, { html: page.body });
    expect(again.status).toBe(200);
    expect(again.body).not.toContain('name="passwordRepeat"');
    expect(text(again.body)).toContain("Link ne važi");

    // altes Passwort gilt nicht mehr; das neue meldet an (die Sperre ist mit dem Zurücksetzen aufgehoben)
    const old = await ana.submit("/prijava", 'name="password"', { email: anaEmail, password: PASSWORD });
    expect(old.status).toBe(200);
    const fresh = await ana.submit("/prijava", 'name="password"', { email: anaEmail, password: NEW_PASSWORD });
    expect(fresh.status).toBe(303);
    expect(text((await ana.open("/")).body)).toContain("Zdravo, Ana.");
    // angemeldet führt die Anmeldeseite zur Startseite
    expect((await ana.get("/prijava")).status).toBe(307);
  });

  it("Abmelden über die API (mit passender Herkunft)", async () => {
    const reply = await marko.request("POST", "/api/session/logout", { headers: { origin: base } });
    expect(reply.status).toBe(204);
    expect(marko.cookie(SESSION_COOKIE)).toBeUndefined();
    expect((await marko.get("/")).status).toBe(307);
  });

  it("in keiner Antwort steht ein Schlüssel oder ein Sitzungs-Token im Klartext", async () => {
    // auch die Skripte, die die Seiten laden
    const guest = new Visitor();
    all.push(guest);
    const scripts = new Set<string>();
    for (const visitor of all) {
      for (const entry of visitor.seen) {
        for (const match of entry.text.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css))"/g)) scripts.add(match[1] ?? "");
      }
    }
    expect(scripts.size).toBeGreaterThan(3);
    for (const file of scripts) await guest.get(file);

    // alle Sitzungs-Token, die in diesem Lauf vergeben wurden
    const tokens = new Set<string>();
    for (const visitor of all) {
      const current = visitor.cookie(SESSION_COOKIE);
      if (current) tokens.add(current);
    }
    const mockState = fs.readFileSync(path.join(dir, "mock.json"), "utf8");
    expect(mockState).not.toContain("cpk_"); // selbst die Beispieldaten kennen nur den Hash

    let checked = 0;
    for (const visitor of [...all, ana, marko]) {
      for (const entry of visitor.seen) {
        checked += 1;
        expect(entry.text, entry.what).not.toContain("cpk_");
        expect(entry.text, entry.what).not.toContain("cps_");
        expect(entry.text, entry.what).not.toContain(SERVICE_KEY);
        expect(entry.text, entry.what).not.toContain(KEY_SECRET);
        expect(entry.text, entry.what).not.toContain(PASSWORD);
        expect(entry.text, entry.what).not.toContain(NEW_PASSWORD);
        // Sitzungs-Token: Der gebaute Server gibt es nirgends aus. Der ENTWICKLUNGSSERVER von Next
        // hängt an jede Seite Fehlersuch-Daten für die React-Werkzeuge – darin stehen auch die
        // Kopfzeilen und Cookies der eigenen Anfrage. Das betrifft nur `next dev` auf dem eigenen
        // Rechner; dort wird das Token deshalb nur in API-Antworten und Skripten geprüft.
        const strict = PROD || entry.what.includes("/api/") || entry.what.includes("/_next/static/");
        if (strict) for (const token of tokens) expect(entry.text, entry.what).not.toContain(token);
      }
    }
    expect(checked).toBeGreaterThan(80);
    // und das Protokoll des Servers nennt sie auch nicht
    expect(serverLog).not.toContain("cpk_");
    expect(serverLog).not.toContain("cps_");
    expect(serverLog).not.toContain(KEY_SECRET);
    for (const token of tokens) expect(serverLog).not.toContain(token);
  });
});
