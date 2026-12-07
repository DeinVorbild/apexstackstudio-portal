/**
 * Aufrufe der eigenen Route-Handler aus dem Browser. Liefert nie eine Ausnahme, sondern immer ein
 * Ergebnis, das die Oberfläche in einen verständlichen Satz übersetzen kann.
 * Adressen kommen ausschließlich aus dem Code der Bausteine – nie aus einer Eingabe.
 */
export type ApiProblem =
  | "network"
  | "unauthorized"
  | "forbidden"
  | "notFound"
  | "invalid"
  | "conflict"
  | "tooLarge"
  | "unsupportedType"
  | "rateLimited"
  | "unavailable";

export interface ApiFailure {
  ok: false;
  problem: ApiProblem;
  status: number;
  /** bei 429: so lange zurückhalten (Kopfzeile Retry-After) */
  retryAfterMs: number | null;
  /** bei 400: welche Felder abgelehnt wurden */
  fields?: Record<string, string>;
}

export type ApiResult<T> = { ok: true; status: number; data: T } | ApiFailure;

export function problemFromStatus(status: number): ApiProblem {
  switch (status) {
    case 400:
    case 422:
      return "invalid";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "notFound";
    case 409:
      return "conflict";
    case 413:
      return "tooLarge";
    case 415:
      return "unsupportedType";
    case 429:
      return "rateLimited";
    default:
      return "unavailable";
  }
}

/** Retry-After in Millisekunden (Sekunden laut Kopfzeile), begrenzt auf 1 s bis 5 min. */
export function retryAfterMs(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(300_000, Math.max(1_000, Math.ceil(seconds) * 1000));
}

function fieldsOf(body: unknown): Record<string, string> | undefined {
  const fields = (body as { error?: { fields?: unknown } } | null)?.error?.fields;
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return undefined;
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(fields as Record<string, unknown>)) {
    if (typeof value === "string") out[name] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

export function failure(status: number, retryHeader: string | null, body: unknown): ApiFailure {
  return {
    ok: false,
    problem: problemFromStatus(status),
    status,
    retryAfterMs: status === 429 ? (retryAfterMs(retryHeader) ?? 30_000) : null,
    fields: fieldsOf(body),
  };
}

export interface ApiCallOptions {
  method?: "GET" | "POST";
  json?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export async function apiCall<T>(path: string, options: ApiCallOptions = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.json !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? (options.json !== undefined ? "POST" : "GET"),
      headers,
      body: options.json !== undefined ? JSON.stringify(options.json) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: options.signal,
    });
  } catch {
    return { ok: false, problem: "network", status: 0, retryAfterMs: null };
  }
  let body: unknown = null;
  if (response.status !== 204) {
    try {
      body = await response.json();
    } catch {
      body = null;
    }
  }
  if (!response.ok) return failure(response.status, response.headers.get("retry-after"), body);
  return { ok: true, status: response.status, data: body as T };
}

/** Die Sitzung gilt nicht mehr (abgelaufen oder Zugang gesperrt): zur Anmeldung. */
export function goToLogin(): void {
  window.location.assign("/prijava?stanje=sesija");
}

export interface UploadedFile {
  id: string;
  name: string;
  sizeBytes: number;
  mime: string;
}

export interface UploadHandle {
  done: Promise<ApiResult<UploadedFile>>;
  abort: () => void;
}

/**
 * Lädt eine Datei hoch und meldet den Fortschritt (0–100). XMLHttpRequest statt fetch, weil nur
 * dort der Fortschritt des Hochladens in jedem Browser ankommt.
 */
export function uploadFile(
  file: File,
  options: { key: string; projectId?: string | null; category?: string; onProgress?: (percent: number) => void },
): UploadHandle {
  const xhr = new XMLHttpRequest();
  const done = new Promise<ApiResult<UploadedFile>>((resolve) => {
    const form = new FormData();
    form.append("file", file, file.name);
    if (options.projectId) form.append("projectId", options.projectId);
    if (options.category) form.append("category", options.category);

    xhr.open("POST", "/api/files");
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Idempotency-Key", options.key);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        // 100 % erst, wenn der Server geantwortet hat
        options.onProgress?.(Math.min(99, Math.floor((event.loaded / event.total) * 100)));
      }
    };
    const network = () => resolve({ ok: false, problem: "network", status: 0, retryAfterMs: null });
    xhr.onerror = network;
    xhr.onabort = network;
    xhr.ontimeout = network;
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && body && typeof body === "object") {
        options.onProgress?.(100);
        resolve({ ok: true, status: xhr.status, data: body as UploadedFile });
      } else {
        resolve(failure(xhr.status, xhr.getResponseHeader("retry-after"), body));
      }
    };
    xhr.send(form);
  });
  return { done, abort: () => xhr.abort() };
}
