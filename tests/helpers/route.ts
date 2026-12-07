import { vi } from "vitest";

/**
 * Route-Handler und Server-Aktionen ohne laufenden Server prüfen: `next/headers` und
 * `next/navigation` werden durch kleine Nachbauten ersetzt. Alles andere ist echt – Sitzung aus
 * der Datenbank, Herkunftsprüfung, Datenschicht (Beispieldaten).
 *
 * Wichtig: Diese Datei als ERSTE importieren, vor den Handlern – sonst laden die schon das echte Modul.
 */

const state = vi.hoisted(() => ({
  headers: new Headers(),
  cookies: new Map<string, string>(),
  /** was eine Aktion an Cookies gesetzt hat (Name → Wert und Optionen) */
  written: [] as Array<{ name: string; value: string; options?: Record<string, unknown> }>,
}));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
  cookies: async () => ({
    get: (name: string) => (state.cookies.has(name) ? { name, value: state.cookies.get(name) ?? "" } : undefined),
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      state.written.push({ name, value, options });
      if (value === "" || options?.maxAge === 0) state.cookies.delete(name);
      else state.cookies.set(name, value);
    },
  }),
}));

/** `redirect()` beendet eine Aktion – im Test als erkennbare Ausnahme. */
export class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`redirect:${url}`);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

export const ORIGIN = "http://localhost:3020";
export const SESSION_COOKIE = "apex_portal_session";

export interface CallOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  /** Sitzungs-Token des Besuchers; ohne = nicht angemeldet */
  token?: string | null;
  /** Kopfzeile Origin; Vorgabe: die Adresse des Panels. `null` = fehlt. */
  origin?: string | null;
  secFetchSite?: string;
  headers?: Record<string, string>;
  json?: unknown;
  body?: BodyInit;
  /** Werte aus der Adresse, z. B. { id: "…" } */
  params?: Record<string, string>;
}

export interface CallResult {
  status: number;
  headers: Headers;
  text: string;
  bytes: Uint8Array;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
}

/** Stellt Kopfzeilen und Cookies der „laufenden Anfrage“ ein (für Handler und Aktionen). */
export function visitor(options: { token?: string | null; origin?: string | null; secFetchSite?: string } = {}): void {
  const headers = new Headers({ host: "localhost:3020", "user-agent": "vitest" });
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  if (origin !== null) headers.set("origin", origin);
  if (options.secFetchSite) headers.set("sec-fetch-site", options.secFetchSite);
  state.headers = headers;
  state.cookies = new Map(options.token ? [[SESSION_COOKIE, options.token]] : []);
  state.written = [];
}

export function writtenCookies() {
  return state.written;
}

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;

/** Ruft einen Route-Handler so auf, wie Next es täte. */
export async function call(handler: unknown, path: string, options: CallOptions = {}): Promise<CallResult> {
  const method = options.method ?? (options.json !== undefined || options.body !== undefined ? "POST" : "GET");
  // GET schickt der Browser ohne Origin; schreibende Aufrufe mit
  visitor({
    token: options.token,
    origin: options.origin === undefined ? (method === "GET" ? null : ORIGIN) : options.origin,
    secFetchSite: options.secFetchSite,
  });
  const headers = new Headers(options.headers);
  let body: BodyInit | undefined = options.body;
  if (options.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.json);
  }
  const request = new Request(`${ORIGIN}${path}`, { method, headers, body });
  const response = await (handler as Handler)(request, { params: Promise.resolve(options.params ?? {}) });
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, text, bytes, json };
}

/** Führt eine Server-Aktion aus und fängt die Weiterleitung ab. */
export async function runAction<T>(action: () => Promise<T>): Promise<{ result?: T; redirect?: string }> {
  try {
    return { result: await action() };
  } catch (err) {
    if (err instanceof RedirectSignal) return { redirect: err.url };
    throw err;
  }
}
