import "server-only";
import { apiError } from "./api";
import { panelFor, type BoundPanelData } from "./cc/client";
import type { BinaryFile, ChatMessage, PortalFeatures, PortalIssue, PortalRequest } from "./cc/types";
import type { ActiveSession } from "./session";
import { FILE_TYPES, IDEMPOTENCY_PATTERN } from "@/components/panel/write/rules";

/**
 * Hilfen für die Route-Handler der Bereiche zum Mitmachen (Chat, Dateien, Angebote, Freigaben, Anfragen,
 * Fehlermeldungen).
 * Sie ergänzen den Rahmen aus ./api.ts: Dort stehen Herkunftsprüfung, Sitzung und die Übersetzung
 * der Fehler; hier steht, was diese Handler zusätzlich gemeinsam haben.
 *
 * Grundsatz wie überall im Panel: Der Kunde ergibt sich allein aus der Sitzung. Was der Browser
 * beisteuert (eine Kennung, ein Zeiger, ein Text), wird geprüft und landet als Wert in einem
 * festen Aufruf der Datenschicht – nie in einer frei gebauten Adresse.
 */

/**
 * Datenschicht des angemeldeten Kontos – oder `null`, wenn es den Bereich für diesen Kunden nicht
 * gibt (`features` aus /me). Der Handler antwortet dann mit 404, so wie die Seite des Bereichs.
 */
export async function panelWithFeature(
  session: ActiveSession,
  enabled: (features: PortalFeatures) => boolean,
): Promise<BoundPanelData | null> {
  const panel = panelFor(session.user);
  const me = await panel.getMe();
  return enabled(me.features) ? panel : null;
}

export function notFound(): Response {
  return apiError(404, "not_found");
}

export function invalid(fields?: Record<string, string>): Response {
  return apiError(400, "invalid", fields ? { fields } : undefined);
}

/**
 * JSON aus dem Rumpf einer Anfrage: nur mit passendem Typ, nur bis zur angegebenen Größe, nur ein
 * Objekt. Alles andere ist `null` (der Handler antwortet mit 400).
 */
export async function readJsonObject(request: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown> | null> {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return null;
  const bytes = await readCapped(request, maxBytes);
  if (!bytes) return null;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Liest den Rumpf höchstens bis `maxBytes`. `null` = größer (dann wird nicht weitergelesen).
 * Schützt den Arbeitsspeicher auch, wenn die Längenangabe der Anfrage fehlt.
 */
export async function readCapped(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Idempotency-Key aus der Kopfzeile. `undefined` = keiner mitgeschickt, `null` = mitgeschickt,
 * aber nicht in der erlaubten Form (der Handler antwortet mit 400).
 */
export function idempotencyKey(request: Request): string | undefined | null {
  const raw = request.headers.get("idempotency-key");
  if (raw === null) return undefined;
  return IDEMPOTENCY_PATTERN.test(raw) ? raw : null;
}

const SAFE_TYPES: ReadonlySet<string> = new Set<string>(Object.values(FILE_TYPES));

function asciiName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/[\\/:*?"<>|;%]/g, "_")
    .trim();
  return cleaned.replace(/^\.+/, "") || "datei";
}

function encodeRfc5987(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Datei als Download. Immer als Anhang (nie im Fenster des Panels angezeigt), mit festem Typ und
 * ohne Raten des Browsers. Der Name ist bereinigt: keine Pfade, keine Steuerzeichen.
 */
export function attachment(file: BinaryFile, options: { forceType?: string } = {}): Response {
  const name =
    file.name
      .split(/[\\/]/)
      .pop()
      ?.replace(/[\u0000-\u001f\u007f"]/g, "")
      .trim()
      .slice(0, 150) || "datei";
  const type = options.forceType ?? (SAFE_TYPES.has(file.mime) ? file.mime : "application/octet-stream");
  const body = new Uint8Array(file.data);
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Length": String(body.byteLength),
      "Content-Disposition": `attachment; filename="${asciiName(name)}"; filename*=UTF-8''${encodeRfc5987(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

/** Nachricht so, wie sie an den Browser geht – nur die Felder der Schnittstelle. */
export function publicMessage(message: ChatMessage) {
  return {
    id: message.id,
    at: message.at,
    from: message.from,
    authorName: message.authorName,
    text: message.text,
    attachments: message.attachments.map((a) => ({
      fileId: a.fileId,
      name: a.name,
      sizeBytes: a.sizeBytes,
      mime: a.mime,
    })),
  };
}

/** Anfrage aus „Dodaci“ so, wie sie an den Browser geht – nur die Felder der Schnittstelle. */
export function publicRequest(request: PortalRequest) {
  return {
    id: request.id,
    projectId: request.projectId,
    project: request.project,
    items: request.items.map((item) => ({ code: item.code, title: item.title })),
    note: request.note,
    files: request.files.map((f) => ({ fileId: f.fileId, name: f.name })),
    status: request.status,
    createdAt: request.createdAt,
    createdBy: request.createdBy,
    offerNumber: request.offerNumber,
    invoiceNumber: request.invoiceNumber,
    reply: request.reply,
    messages: request.messages.map((m) => ({ id: m.id, at: m.at, from: m.from, authorName: m.authorName, text: m.text })),
    canMessage: request.canMessage,
  };
}

/** Fehlermeldung aus „Prijava greške“ so, wie sie an den Browser geht – nur die Felder der Schnittstelle. */
export function publicIssue(issue: PortalIssue) {
  return {
    id: issue.id,
    projectId: issue.projectId,
    project: issue.project,
    title: issue.title,
    description: issue.description,
    where: issue.where,
    severity: issue.severity,
    files: issue.files.map((f) => ({ fileId: f.fileId, name: f.name })),
    status: issue.status,
    createdAt: issue.createdAt,
    createdBy: issue.createdBy,
    updatedAt: issue.updatedAt,
    resolvedAt: issue.resolvedAt,
    reply: issue.reply,
    messages: issue.messages.map((m) => ({ id: m.id, at: m.at, from: m.from, authorName: m.authorName, text: m.text })),
    canMessage: issue.canMessage,
  };
}
