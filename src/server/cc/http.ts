import "server-only";
import type { Secret } from "../crypto";
import { CcError } from "./errors";

/**
 * Transport zum Control Center (nur Server zu Server).
 *
 * - Zeitlimit 10 Sekunden je Aufruf.
 * - Der Schlüssel steht ausschließlich in der Kopfzeile `Authorization`. Er erscheint in keiner
 *   Fehlermeldung und in keinem Protokoll; fremde Fehlertexte werden nicht übernommen – nur
 *   Status, Code und (bei 400) die Feldnamen.
 * - Weiterleitungen werden nicht verfolgt (der Schlüssel geht an keine andere Adresse).
 * - Adressen setzt ausschließlich ./portal-v1.ts aus festen Vorlagen zusammen.
 */

export const CC_TIMEOUT_MS = 10_000;

export interface HttpOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export interface JsonRequest {
  method: "GET" | "POST" | "PATCH";
  /** beginnt mit „/“, fertig kodiert */
  path: string;
  key: Secret;
  body?: unknown;
  /** Kopfzeile Idempotency-Key (alle POST mit Kundenschlüssel) */
  idempotencyKey?: string;
}

export interface MultipartRequest {
  path: string;
  key: Secret;
  form: FormData;
  idempotencyKey?: string;
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
}

function cleanFields(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [name, message] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
    if (!/^[A-Za-z0-9_.-]{1,60}$/.test(name)) continue;
    out[name] = typeof message === "string" ? message.slice(0, 200) : "invalid";
  }
  return Object.keys(out).length ? out : undefined;
}

async function errorFrom(res: Response): Promise<CcError> {
  let code = "";
  let fields: Record<string, string> | undefined;
  try {
    const body = (await res.json()) as { error?: { code?: unknown; details?: { fields?: unknown } } } | null;
    if (typeof body?.error?.code === "string") code = body.error.code.replace(/[^a-z0-9_]/gi, "").slice(0, 60);
    fields = cleanFields(body?.error?.details?.fields);
  } catch {
    /* kein JSON – Status reicht */
  }
  const status = res.status;
  const detail = code || undefined;
  switch (status) {
    case 400:
    case 422:
      return new CcError("invalid", { status, fields, detail });
    case 401:
      return new CcError("unauthorized", { status, detail });
    case 404:
      return new CcError("not_found", { status, detail });
    case 409:
      return new CcError("conflict", { status, detail });
    case 413:
      return new CcError("too_large", { status, detail });
    case 415:
      return new CcError("unsupported_type", { status, detail });
    case 502:
      // nur der ausdrückliche Code – jedes andere 502 ist eine gewöhnliche Störung
      if (code === "mail_failed") return new CcError("mail_failed", { status, detail });
      if (code === "mail_unavailable") return new CcError("mail_unavailable", { status, detail });
      return new CcError("unavailable", { status, detail });
    case 429: {
      const retry = Number(res.headers.get("retry-after"));
      return new CcError("rate_limited", {
        status,
        detail,
        retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? Math.min(Math.ceil(retry), 3600) : undefined,
      });
    }
    default:
      return new CcError("unavailable", { status, detail });
  }
}

export class PortalHttp {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? CC_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? fetch;
  }

  private async send(
    method: string,
    path: string,
    key: Secret,
    accept: string,
    options: { json?: unknown; form?: FormData; idempotencyKey?: string } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = { Authorization: `Bearer ${key.reveal()}`, Accept: accept };
    let body: string | FormData | undefined;
    if (options.form) {
      body = options.form; // Content-Type samt Trennzeichen setzt fetch selbst
    } else if (options.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.json);
    }
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey.slice(0, 100);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: "error",
        cache: "no-store",
      });
    } catch (err) {
      // Bewusst ohne den ursprünglichen Fehlertext (kann Adressen und Interna enthalten).
      throw new CcError(isTimeout(err) ? "timeout" : "unavailable");
    }
    if (!res.ok) throw await errorFrom(res);
    return res;
  }

  private async readJson(res: Response): Promise<unknown> {
    if (res.status === 204) return null;
    try {
      return await res.json();
    } catch (err) {
      throw new CcError(isTimeout(err) ? "timeout" : "bad_response", { status: res.status });
    }
  }

  /** JSON-Aufruf. Liefert das rohe JSON – geprüft wird es im Adapter mit dem Schema des Endpunkts. */
  async json(req: JsonRequest): Promise<unknown> {
    const res = await this.send(req.method, req.path, req.key, "application/json", {
      json: req.body,
      idempotencyKey: req.idempotencyKey,
    });
    return this.readJson(res);
  }

  /** Hochladen (multipart/form-data). */
  async multipart(req: MultipartRequest): Promise<unknown> {
    const res = await this.send("POST", req.path, req.key, "application/json", {
      form: req.form,
      idempotencyKey: req.idempotencyKey,
    });
    return this.readJson(res);
  }

  /** Datei-Abruf (PDF, Download). */
  async binary(
    path: string,
    key: Secret,
    accept = "application/pdf",
  ): Promise<{ data: Uint8Array; mime: string; fileName: string | null }> {
    const res = await this.send("GET", path, key, accept);
    let data: Uint8Array;
    try {
      data = new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      throw new CcError(isTimeout(err) ? "timeout" : "bad_response", { status: res.status });
    }
    const mime = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() || "application/octet-stream";
    const disposition = res.headers.get("content-disposition") ?? "";
    const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
    let fileName: string | null = null;
    if (match?.[1]) {
      try {
        fileName = decodeURIComponent(match[1]);
      } catch {
        fileName = match[1];
      }
      fileName = fileName.replace(/[\\/\u0000-\u001f"]/g, "").slice(0, 150) || null;
    }
    return { data, mime, fileName };
  }
}
