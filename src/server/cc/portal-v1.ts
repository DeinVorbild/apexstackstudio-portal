import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { Secret } from "../crypto";
import { logError } from "../log";
import { isLang } from "@/lib/langs";
import { CcError, isCcError } from "./errors";
import { PortalHttp } from "./http";
import type { Ctx, PanelData } from "./panel-data";
import {
  mailboxesSchema,
  mailFoldersSchema,
  mailListSchema,
  mailMessageSchema,
  mailSentSchema,
  appUsageSchema,
  appsSchema,
  chatMessageSchema,
  chatSchema,
  chatUpdatesSchema,
  domainsSchema,
  fileSchema,
  filesSchema,
  invitationInfoSchema,
  invitationRedeemedSchema,
  invoicesSchema,
  issueSchema,
  issuesSchema,
  maintenanceSchema,
  meSchema,
  offerSchema,
  offersSchema,
  overviewSchema,
  preferencesSchema,
  projectsSchema,
  reportSchema,
  reportsSchema,
  requestSchema,
  requestsSchema,
  uptimeSchema,
  visitorDetailSchema,
  visitorsSchema,
  visitorsTodaySchema,
  websitesSchema,
} from "./schemas";
import type {
  MailFolders,
  MailList,
  MailListQuery,
  MailMessage,
  MailSendInput,
  MailSent,
  PortalMailboxes,
  BinaryFile,
  ChatMessage,
  InvitationInfo,
  InvitationRedeemed,
  IssueInput,
  Lang,
  PortalApps,
  PortalAppUsage,
  PortalChat,
  PortalChatUpdates,
  PortalDomains,
  PortalFile,
  PortalFiles,
  PortalInvoices,
  PortalIssue,
  PortalIssues,
  PortalMaintenance,
  PortalMe,
  PortalOffer,
  PortalOffers,
  PortalOverview,
  PortalPreferences,
  PortalProjects,
  PortalReport,
  PortalReports,
  PortalRequest,
  PortalRequests,
  PortalUptime,
  PortalVisitorDetail,
  PortalVisitors,
  PortalVisitorsToday,
  PortalWebsites,
  RequestInput,
  UploadInput,
} from "./types";

/**
 * Adapter „portalV1“: die echte Kunden-Schnittstelle des Control Centers
 * (docs/KUNDENPANEL-SCHNITTSTELLE.md, Basis z. B. http://127.0.0.1:4100/api/portal/v1).
 *
 * - Dienstschlüssel `cps_…` NUR für /invitations/lookup, /invitations/redeem und
 *   /users/password-reset-mail.
 * - Alles andere mit dem Kundenschlüssel `cpk_…` des angemeldeten Benutzers. Der Kunde ergibt
 *   sich allein aus diesem Schlüssel; es gibt keinen Parameter „Kunde“.
 * - Je Endpunkt genau eine Funktion mit fester Adresse. Was der Browser beisteuern darf
 *   (Zeitraum, Website, Monat, Rechnungsnummer), wird hier geprüft und kodiert.
 * - Jede Antwort läuft durch ihr Schema (./schemas.ts); unbekannte Felder fallen weg.
 *
 * - Jeder POST mit Kundenschlüssel trägt einen `Idempotency-Key` (uuid): gleicher Schlüssel
 *   innerhalb von 24 h → gleiche Antwort ohne neue Wirkung.
 *
 * Noch nicht im Control Center gebaut: Freigaben und Aktivität. Diese Funktionen melden
 * `not_available`; `features` aus /me blendet die Bereiche ohnehin aus. Angebote (Abschnitt 6)
 * laufen über GET /offers, GET /offers/:number/pdf und POST /offers/:number/accept.
 *
 * Anfragen „Dodaci“ (Vorgabe Abschnitt 14) und Fehlermeldungen „Prijava greške“ (Abschnitt 15)
 * sind dort ebenfalls noch offen. Ihre Funktionen rufen die vereinbarten Adressen schon auf –
 * erreichbar sind sie erst, wenn /me `features.requests` bzw. `features.issues` liefert (bis
 * dahin blendet das Panel die Bereiche aus und die Handler antworten mit 404).
 */

export interface PortalV1Options {
  /** APEX_CC_URL; `null` = nicht eingerichtet */
  baseUrl: string | null;
  /** APEX_CC_SERVICE_KEY; `null` = nicht eingerichtet */
  serviceKey: string | null;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const SITE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;
/** Chat-Kennungen sind fortlaufende Zahlen als Text */
const CHAT_ID = /^\d{1,20}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;
const MAX_ATTACHMENTS = 10;
const MAX_TEXT = 4000;
/** Anfragen „Dodaci“ */
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;
const REQUEST_CODE = /^[a-z0-9-]{2,40}$/;
const MAX_REQUEST_ITEMS = 8;
const MAX_REQUEST_TITLE = 120;
const MAX_REQUEST_NOTE = 2000;
/** Fehlermeldungen „Prijava greške“ */
const ISSUE_SEVERITIES: readonly string[] = ["blocking", "annoying", "minor"];
const ISSUE_TITLE = { min: 3, max: 120 };
const ISSUE_DESCRIPTION = { min: 10, max: 4000 };
const MAX_ISSUE_WHERE = 300;
const ISSUE_COMMENT = { min: 5, max: 1000 };
/** E-pošta (3d) */
const MAILBOX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAIL_ATTACHMENT_ID = /^\d{1,4}$/;
const MAIL_MAX_UIDS = 500;
const MAIL_MAX_RECIPIENTS = 50;
const MAIL_MAX_SUBJECT = 500;
const MAIL_MAX_TEXT = 200_000;
const MAIL_MAX_ATTACHMENTS = 20;
export const MAIL_SEND_MAX_BYTES = 25 * 1024 * 1024;
/** Gespräch zum Ticket (Fassung 12): Kunden-Antwort */
const TICKET_MESSAGE = { min: 1, max: 2000 };

function days(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new CcError("invalid", { fields: { days: "range" } });
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function segment(value: string, field: string): string {
  // eine Angabe für genau ein Stück der Adresse: keine Steuerzeichen, kein „/“, keine Punkte-Pfade
  if (value.length < 1 || value.length > 80 || /[\u0000-\u001f/\\?#]/.test(value) || value === "." || value === "..") {
    throw new CcError("not_found", { detail: field });
  }
  return encodeURIComponent(value);
}

function mailbox(id: string): string {
  if (!MAILBOX_ID.test(id)) throw new CcError("not_found", { detail: "mailbox" });
  return id.toLowerCase();
}

function mailFolder(path: string): string {
  // Ordnerpfade kommen aus der Ordnerliste des Postfachs (z. B. „INBOX.Sent“) – nur Länge und Steuerzeichen prüfen
  if (path.length < 1 || path.length > 500 || /[\u0000-\u001f\u007f]/.test(path)) throw new CcError("not_found", { detail: "folder" });
  return path;
}

function mailUid(uid: number): number {
  if (!Number.isSafeInteger(uid) || uid < 1) throw new CcError("not_found", { detail: "uid" });
  return uid;
}

function mailUids(uids: number[]): number[] {
  if (uids.length < 1 || uids.length > MAIL_MAX_UIDS) throw new CcError("invalid", { fields: { uids: "count" } });
  return uids.map(mailUid);
}

const EMAIL = /^[^\s@<>(),;:"\\]{1,64}@[^\s@<>(),;:"\\]{1,253}\.[^\s@<>(),;:"\\]{2,63}$/;

function recipients(list: string[] | undefined, field: string, required: boolean): string[] {
  const clean = (list ?? []).map((a) => a.trim()).filter(Boolean);
  if (required && clean.length === 0) throw new CcError("invalid", { fields: { [field]: "required" } });
  if (clean.length > MAIL_MAX_RECIPIENTS) throw new CcError("invalid", { fields: { [field]: "too_many" } });
  for (const a of clean) if (!EMAIL.test(a)) throw new CcError("invalid", { fields: { [field]: "format" } });
  return clean;
}

function notAvailable(): never {
  throw new CcError("not_available");
}

export class PortalV1Adapter implements PanelData {
  private readonly http: PortalHttp | null;
  private readonly serviceKey: Secret | null;

  constructor(options: PortalV1Options) {
    this.http = options.baseUrl
      ? new PortalHttp({ baseUrl: options.baseUrl, timeoutMs: options.timeoutMs, fetch: options.fetch })
      : null;
    this.serviceKey = options.serviceKey ? new Secret(options.serviceKey) : null;
  }

  private transport(): PortalHttp {
    if (!this.http) throw new CcError("unavailable", { detail: "APEX_CC_URL fehlt" });
    return this.http;
  }

  private parse<T>(schema: z.ZodType<T>, raw: unknown): T {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      // nur WO es nicht passt – nie die Werte selbst
      const where = parsed.error.issues.slice(0, 3).map((i) => i.path.join(".")).join(", ");
      throw new CcError("bad_response", { detail: where });
    }
    return parsed.data;
  }

  private async get<T>(ctx: Ctx, path: string, schema: z.ZodType<T>): Promise<T> {
    return this.parse(schema, await this.transport().json({ method: "GET", path, key: ctx.key }));
  }

  private idempotencyKey(given?: string): string {
    return given && IDEMPOTENCY_KEY.test(given) ? given : randomUUID();
  }

  private async pdf(ctx: Ctx, path: string, fallbackName: string): Promise<BinaryFile> {
    const file = await this.transport().binary(path, ctx.key);
    if (file.mime !== "application/pdf") throw new CcError("bad_response", { detail: "kein PDF" });
    return { name: file.fileName ?? fallbackName, mime: file.mime, data: file.data };
  }

  // ---- Einladung (Dienstschlüssel) ----------------------------------------------------------

  private async service<T>(path: string, body: unknown, schema: z.ZodType<T> | null): Promise<T | null> {
    if (!this.serviceKey) throw new CcError("unavailable", { detail: "APEX_CC_SERVICE_KEY fehlt" });
    try {
      const raw = await this.transport().json({ method: "POST", path, key: this.serviceKey, body });
      return schema ? this.parse(schema, raw) : null;
    } catch (err) {
      if (isCcError(err) && err.code === "unauthorized") {
        // Der Dienstschlüssel des Panels stimmt nicht – Störung des Panels, nicht des Besuchers.
        logError("control-center", "Dienstschlüssel abgelehnt (401) – APEX_CC_SERVICE_KEY prüfen");
        throw new CcError("unavailable", { status: 401, detail: "Dienstschlüssel" });
      }
      throw err;
    }
  }

  async lookupInvitation(token: string): Promise<InvitationInfo> {
    if (!TOKEN.test(token)) throw new CcError("not_found");
    const info = await this.service("/invitations/lookup", { token }, invitationInfoSchema);
    if (!info) throw new CcError("bad_response");
    return info;
  }

  async redeemInvitation(token: string, email: string, name: string): Promise<InvitationRedeemed> {
    if (!TOKEN.test(token)) throw new CcError("not_found");
    const redeemed = await this.service("/invitations/redeem", { token, email, name }, invitationRedeemedSchema);
    if (!redeemed) throw new CcError("bad_response");
    return redeemed;
  }

  /** POST /users/password-reset-mail → 204. Grenze dort: 3 je Benutzer und Stunde, 10 Aufrufe pro Minute. */
  async sendPasswordResetMail(ccUserId: string, link: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(ccUserId)) throw new CcError("not_found");
    if (!/^https?:\/\/\S{1,1000}$/.test(link)) throw new CcError("invalid", { fields: { link: "format" } });
    await this.service("/users/password-reset-mail", { userId: ccUserId, link }, null);
  }

  // ---- Lesen (Kundenschlüssel) --------------------------------------------------------------

  getMe(ctx: Ctx): Promise<PortalMe> {
    return this.get(ctx, "/me", meSchema);
  }

  getOverview(ctx: Ctx): Promise<PortalOverview> {
    return this.get(ctx, "/overview", overviewSchema);
  }

  getProjects(ctx: Ctx): Promise<PortalProjects> {
    return this.get(ctx, "/projects", projectsSchema);
  }

  getWebsites(ctx: Ctx): Promise<PortalWebsites> {
    return this.get(ctx, "/websites", websitesSchema);
  }

  getUptime(ctx: Ctx, n: number): Promise<PortalUptime> {
    return this.get(ctx, `/uptime?days=${days(n, 7, 90)}`, uptimeSchema);
  }

  getVisitors(ctx: Ctx, n: number): Promise<PortalVisitors> {
    return this.get(ctx, `/visitors?days=${days(n, 7, 180)}`, visitorsSchema);
  }

  async getVisitorDetail(ctx: Ctx, siteId: string): Promise<PortalVisitorDetail> {
    // „today“ ist ein eigener Endpunkt und nie eine Website-Kennung
    if (!SITE_ID.test(siteId) || siteId === "today") throw new CcError("not_found");
    return this.get(ctx, `/visitors/${encodeURIComponent(siteId)}`, visitorDetailSchema);
  }

  getVisitorsToday(ctx: Ctx): Promise<PortalVisitorsToday> {
    return this.get(ctx, "/visitors/today", visitorsTodaySchema);
  }

  getDomains(ctx: Ctx): Promise<PortalDomains> {
    return this.get(ctx, "/domains", domainsSchema);
  }

  getMaintenance(ctx: Ctx): Promise<PortalMaintenance> {
    return this.get(ctx, "/maintenance", maintenanceSchema);
  }

  getApps(ctx: Ctx): Promise<PortalApps> {
    return this.get(ctx, "/apps", appsSchema);
  }

  getAppUsage(ctx: Ctx, n: number): Promise<PortalAppUsage> {
    return this.get(ctx, `/apps/usage?days=${days(n, 7, 180)}`, appUsageSchema);
  }

  getInvoices(ctx: Ctx): Promise<PortalInvoices> {
    return this.get(ctx, "/invoices", invoicesSchema);
  }

  async getInvoicePdf(ctx: Ctx, number: string): Promise<BinaryFile> {
    return this.pdf(ctx, `/invoices/${segment(number, "number")}/pdf`, `racun-${number.replace(/[^\w.-]/g, "_")}.pdf`);
  }

  getReports(ctx: Ctx): Promise<PortalReports> {
    return this.get(ctx, "/reports", reportsSchema);
  }

  async getReport(ctx: Ctx, month: string): Promise<PortalReport> {
    if (!MONTH.test(month)) throw new CcError("invalid", { fields: { month: "format" } });
    return this.get(ctx, `/reports/${month}`, reportSchema);
  }

  async getReportPdf(ctx: Ctx, month: string, lang: Lang): Promise<BinaryFile> {
    if (!MONTH.test(month)) throw new CcError("invalid", { fields: { month: "format" } });
    if (!isLang(lang)) throw new CcError("invalid", { fields: { lang: "unknown" } });
    return this.pdf(ctx, `/reports/${month}/pdf?lang=${lang}`, `izvjestaj-${month}.pdf`);
  }

  // ---- Chat (ein Gespräch je Kunde) ----------------------------------------------------------

  async getChat(ctx: Ctx, before?: string, limit = 50): Promise<PortalChat> {
    if (before !== undefined && !CHAT_ID.test(before)) throw new CcError("not_found");
    const n = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.trunc(limit))) : 50;
    const query = before === undefined ? `limit=${n}` : `before=${before}&limit=${n}`;
    return this.get(ctx, `/chat/messages?${query}`, chatSchema);
  }

  async getChatUpdates(ctx: Ctx, after?: string | null): Promise<PortalChatUpdates> {
    if (after !== undefined && after !== null && !CHAT_ID.test(after)) throw new CcError("not_found");
    return this.get(ctx, after ? `/chat/updates?after=${after}` : "/chat/updates", chatUpdatesSchema);
  }

  async sendChatMessage(ctx: Ctx, text: string, fileIds: string[] = [], idempotencyKey?: string): Promise<ChatMessage> {
    const clean = text.replace(/\r\n/g, "\n").trim();
    if (clean.length > MAX_TEXT) throw new CcError("invalid", { fields: { text: "too_long" } });
    if (fileIds.length > MAX_ATTACHMENTS) throw new CcError("invalid", { fields: { fileIds: "too_many" } });
    if (clean.length === 0 && fileIds.length === 0) throw new CcError("invalid", { fields: { text: "required" } });
    for (const id of fileIds) segment(id, "fileIds");
    const raw = await this.transport().json({
      method: "POST",
      path: "/chat/messages",
      key: ctx.key,
      body: fileIds.length ? { text: clean, fileIds } : { text: clean },
      idempotencyKey: this.idempotencyKey(idempotencyKey),
    });
    return this.parse(chatMessageSchema, raw);
  }

  async markChatRead(ctx: Ctx, upTo: string): Promise<void> {
    if (!CHAT_ID.test(upTo)) throw new CcError("not_found");
    await this.transport().json({
      method: "POST",
      path: "/chat/read",
      key: ctx.key,
      body: { upTo },
      idempotencyKey: this.idempotencyKey(),
    });
  }

  // ---- Dateien ------------------------------------------------------------------------------

  async getFiles(ctx: Ctx, projectId?: string): Promise<PortalFiles> {
    const path = projectId === undefined ? "/files" : `/files?projectId=${segment(projectId, "projectId")}`;
    return this.get(ctx, path, filesSchema);
  }

  async downloadFile(ctx: Ctx, id: string): Promise<BinaryFile> {
    const file = await this.transport().binary(`/files/${segment(id, "id")}/download`, ctx.key, "*/*");
    return { name: file.fileName ?? "datei", mime: file.mime, data: file.data };
  }

  /** POST /files (multipart). Größe und Typ prüft das Control Center verbindlich (413, 415). */
  async uploadFile(ctx: Ctx, input: UploadInput): Promise<PortalFile> {
    if (input.data.byteLength === 0) throw new CcError("invalid", { fields: { file: "required" } });
    if (input.data.byteLength > 25 * 1024 * 1024) throw new CcError("too_large");
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(input.data)], { type: input.mime || "application/octet-stream" }), input.name);
    if (input.projectId) form.append("projectId", input.projectId);
    if (input.category) form.append("category", input.category);
    const raw = await this.transport().multipart({
      path: "/files",
      key: ctx.key,
      form,
      idempotencyKey: this.idempotencyKey(input.idempotencyKey),
    });
    return this.parse(fileSchema, raw);
  }

  // ---- Anfragen „Dodaci“: Zusätze und Änderungen (⏳ im Control Center noch offen) -------------

  getRequests(ctx: Ctx): Promise<PortalRequests> {
    return this.get(ctx, "/requests", requestsSchema);
  }

  /** POST /requests → 201 mit der Anfrage im Stand „sent“. Verbindlich prüft das Control Center. */
  async createRequest(ctx: Ctx, input: RequestInput, idempotencyKey?: string): Promise<PortalRequest> {
    segment(input.projectId, "projectId");
    const items = (Array.isArray(input.items) ? input.items : []).map((item) => ({
      code: typeof item?.code === "string" ? item.code : "",
      title: typeof item?.title === "string" ? item.title.trim() : "",
    }));
    if (items.length < 1) throw new CcError("invalid", { fields: { items: "required" } });
    if (items.length > MAX_REQUEST_ITEMS) throw new CcError("invalid", { fields: { items: "too_many" } });
    if (items.some((i) => !REQUEST_CODE.test(i.code) || i.title.length < 1 || i.title.length > MAX_REQUEST_TITLE)) {
      throw new CcError("invalid", { fields: { items: "format" } });
    }
    const note = (input.note ?? "").replace(/\r\n?/g, "\n").trim();
    if (note.length > MAX_REQUEST_NOTE) throw new CcError("invalid", { fields: { note: "too_long" } });
    const fileIds = [...new Set(input.fileIds ?? [])];
    if (fileIds.length > MAX_ATTACHMENTS) throw new CcError("invalid", { fields: { fileIds: "too_many" } });
    for (const id of fileIds) segment(id, "fileIds");
    const body: Record<string, unknown> = { projectId: input.projectId, items };
    if (note.length) body.note = note;
    if (fileIds.length) body.fileIds = fileIds;
    const raw = await this.transport().json({
      method: "POST",
      path: "/requests",
      key: ctx.key,
      body,
      idempotencyKey: this.idempotencyKey(idempotencyKey),
    });
    return this.parse(requestSchema, raw);
  }

  /** POST /requests/:id/withdraw → 200 im Stand „closed“; 409, wenn nicht mehr „sent“. */
  async withdrawRequest(ctx: Ctx, id: string): Promise<PortalRequest> {
    if (!REQUEST_ID.test(id)) throw new CcError("not_found");
    const raw = await this.transport().json({
      method: "POST",
      path: `/requests/${encodeURIComponent(id)}/withdraw`,
      key: ctx.key,
      body: {},
      idempotencyKey: this.idempotencyKey(),
    });
    return this.parse(requestSchema, raw);
  }

  /** POST /requests/:id/messages → 201 mit der Anfrage samt Gespräch; 409, wenn abgeschlossen. */
  async sendRequestMessage(ctx: Ctx, id: string, text: string, idempotencyKey?: string): Promise<PortalRequest> {
    if (!REQUEST_ID.test(id)) throw new CcError("not_found");
    const message = typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
    if (message.length < TICKET_MESSAGE.min) throw new CcError("invalid", { fields: { text: "too_short" } });
    if (message.length > TICKET_MESSAGE.max) throw new CcError("invalid", { fields: { text: "too_long" } });
    const raw = await this.transport().json({
      method: "POST",
      path: `/requests/${encodeURIComponent(id)}/messages`,
      key: ctx.key,
      body: { text: message },
      idempotencyKey: this.idempotencyKey(idempotencyKey),
    });
    return this.parse(requestSchema, raw);
  }

  // ---- Fehlermeldungen „Prijava greške“ (⏳ im Control Center noch offen) ----------------------

  getIssues(ctx: Ctx): Promise<PortalIssues> {
    return this.get(ctx, "/issues", issuesSchema);
  }

  /** POST /issues → 201 mit der Meldung im Stand „reported“. Verbindlich prüft das Control Center. */
  async createIssue(ctx: Ctx, input: IssueInput, idempotencyKey?: string): Promise<PortalIssue> {
    segment(input.projectId, "projectId");
    const title = typeof input.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
    if (title.length < ISSUE_TITLE.min) throw new CcError("invalid", { fields: { title: "too_short" } });
    if (title.length > ISSUE_TITLE.max) throw new CcError("invalid", { fields: { title: "too_long" } });
    const description = typeof input.description === "string" ? input.description.replace(/\r\n?/g, "\n").trim() : "";
    if (description.length < ISSUE_DESCRIPTION.min) throw new CcError("invalid", { fields: { description: "too_short" } });
    if (description.length > ISSUE_DESCRIPTION.max) throw new CcError("invalid", { fields: { description: "too_long" } });
    const where = typeof input.where === "string" ? input.where.replace(/\s+/g, " ").trim() : "";
    if (where.length > MAX_ISSUE_WHERE) throw new CcError("invalid", { fields: { where: "too_long" } });
    if (!ISSUE_SEVERITIES.includes(input.severity)) throw new CcError("invalid", { fields: { severity: "unknown" } });
    const fileIds = [...new Set(input.fileIds ?? [])];
    if (fileIds.length > MAX_ATTACHMENTS) throw new CcError("invalid", { fields: { fileIds: "too_many" } });
    for (const id of fileIds) segment(id, "fileIds");
    const body: Record<string, unknown> = { projectId: input.projectId, title, description, severity: input.severity };
    if (where.length) body.where = where;
    if (fileIds.length) body.fileIds = fileIds;
    const raw = await this.transport().json({
      method: "POST",
      path: "/issues",
      key: ctx.key,
      body,
      idempotencyKey: this.idempotencyKey(idempotencyKey),
    });
    return this.parse(issueSchema, raw);
  }

  /** POST /issues/:id/reopen → 200 im Stand „reported“; 409, wenn nicht „resolved“ oder „rejected“. */
  async reopenIssue(ctx: Ctx, id: string, comment: string): Promise<PortalIssue> {
    if (!REQUEST_ID.test(id)) throw new CcError("not_found");
    const text = typeof comment === "string" ? comment.replace(/\r\n?/g, "\n").trim() : "";
    if (text.length < ISSUE_COMMENT.min) throw new CcError("invalid", { fields: { comment: "too_short" } });
    if (text.length > ISSUE_COMMENT.max) throw new CcError("invalid", { fields: { comment: "too_long" } });
    const raw = await this.transport().json({
      method: "POST",
      path: `/issues/${encodeURIComponent(id)}/reopen`,
      key: ctx.key,
      body: { comment: text },
      idempotencyKey: this.idempotencyKey(),
    });
    return this.parse(issueSchema, raw);
  }

  /** POST /issues/:id/messages → 201 mit der Störung samt Gespräch; 409, wenn abgeschlossen. */
  async sendIssueMessage(ctx: Ctx, id: string, text: string, idempotencyKey?: string): Promise<PortalIssue> {
    if (!REQUEST_ID.test(id)) throw new CcError("not_found");
    const message = typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
    if (message.length < TICKET_MESSAGE.min) throw new CcError("invalid", { fields: { text: "too_short" } });
    if (message.length > TICKET_MESSAGE.max) throw new CcError("invalid", { fields: { text: "too_long" } });
    const raw = await this.transport().json({
      method: "POST",
      path: `/issues/${encodeURIComponent(id)}/messages`,
      key: ctx.key,
      body: { text: message },
      idempotencyKey: this.idempotencyKey(idempotencyKey),
    });
    return this.parse(issueSchema, raw);
  }

  // ---- Schreiben (Kundenschlüssel) ----------------------------------------------------------

  async updatePreferences(ctx: Ctx, patch: Partial<PortalPreferences>): Promise<PortalPreferences> {
    const body: Partial<PortalPreferences> = {};
    if (patch.language !== undefined) {
      if (!isLang(patch.language)) throw new CcError("invalid", { fields: { language: "unknown" } });
      body.language = patch.language;
    }
    if (patch.emailNotifications !== undefined) {
      if (typeof patch.emailNotifications !== "boolean") {
        throw new CcError("invalid", { fields: { emailNotifications: "type" } });
      }
      body.emailNotifications = patch.emailNotifications;
    }
    if (Object.keys(body).length === 0) throw new CcError("invalid", { fields: { preferences: "empty" } });
    const raw = await this.transport().json({ method: "PATCH", path: "/me/preferences", key: ctx.key, body });
    return this.parse(preferencesSchema, raw);
  }

  // ---- Angebote „Ponude“ (Vorgabe Abschnitt 6) ---------------------------------------------

  getOffers(ctx: Ctx): Promise<PortalOffers> {
    return this.get(ctx, "/offers", offersSchema);
  }

  async getOfferPdf(ctx: Ctx, number: string): Promise<BinaryFile> {
    return this.pdf(ctx, `/offers/${segment(number, "number")}/pdf`, `ponuda-${number.replace(/[^\w.-]/g, "_")}.pdf`);
  }

  /**
   * POST /offers/:number/accept → 200 mit dem Angebot im Stand „accepted“ (invoiceNumber in der Regel null:
   * die Rechnung bestätigt ApexStack erst danach). 409, wenn es nicht mehr offen ist; fremde Nummer 404.
   */
  async acceptOffer(ctx: Ctx, number: string): Promise<PortalOffer> {
    const raw = await this.transport().json({
      method: "POST",
      path: `/offers/${segment(number, "number")}/accept`,
      key: ctx.key,
      body: {},
      idempotencyKey: this.idempotencyKey(),
    });
    return this.parse(offerSchema, raw);
  }

  // ---- ⏳ im Control Center noch nicht gebaut (Freigaben, Geschäftszahlen) -------------------
  // Sobald ein Teil dort fertig ist: hier die feste Adresse eintragen, Schema in ./schemas.ts
  // ergänzen, POST-Aufrufe mit `Idempotency-Key` senden.

  // ---- E-pošta (Schnittstelle 3d) ------------------------------------------------------------

  getMailboxes(ctx: Ctx): Promise<PortalMailboxes> {
    return this.get(ctx, "/mail/mailboxes", mailboxesSchema);
  }

  getMailFolders(ctx: Ctx, mailboxId: string): Promise<MailFolders> {
    return this.get(ctx, `/mail/${mailbox(mailboxId)}/folders`, mailFoldersSchema);
  }

  getMailMessages(ctx: Ctx, mailboxId: string, query: MailListQuery): Promise<MailList> {
    const params = new URLSearchParams({ folder: mailFolder(query.folder) });
    if (query.page !== undefined) params.set("page", String(Math.min(10_000, Math.max(1, Math.trunc(query.page) || 1))));
    if (query.pageSize !== undefined) params.set("pageSize", String(Math.min(100, Math.max(10, Math.trunc(query.pageSize) || 50))));
    const search = query.search?.trim().slice(0, 200);
    if (search) params.set("search", search);
    return this.get(ctx, `/mail/${mailbox(mailboxId)}/messages?${params.toString()}`, mailListSchema);
  }

  getMailMessage(ctx: Ctx, mailboxId: string, folder: string, uid: number, remoteImages: boolean): Promise<MailMessage> {
    const params = new URLSearchParams({ folder: mailFolder(folder) });
    if (remoteImages) params.set("remoteImages", "1");
    return this.get(ctx, `/mail/${mailbox(mailboxId)}/messages/${mailUid(uid)}?${params.toString()}`, mailMessageSchema);
  }

  async downloadMailAttachment(ctx: Ctx, mailboxId: string, folder: string, uid: number, attachmentId: string): Promise<BinaryFile> {
    if (!MAIL_ATTACHMENT_ID.test(attachmentId)) throw new CcError("not_found", { detail: "attachment" });
    const params = new URLSearchParams({ folder: mailFolder(folder) });
    const file = await this.transport().binary(
      `/mail/${mailbox(mailboxId)}/messages/${mailUid(uid)}/attachments/${attachmentId}?${params.toString()}`,
      ctx.key,
      "*/*",
    );
    return { name: file.fileName ?? "prilog", mime: file.mime, data: file.data };
  }

  async setMailFlags(
    ctx: Ctx,
    mailboxId: string,
    folder: string,
    uids: number[],
    flags: { seen?: boolean; flagged?: boolean },
  ): Promise<void> {
    if (flags.seen === undefined && flags.flagged === undefined) throw new CcError("invalid", { fields: { flags: "required" } });
    await this.transport().json({
      method: "POST",
      path: `/mail/${mailbox(mailboxId)}/flags`,
      key: ctx.key,
      body: { folder: mailFolder(folder), uids: mailUids(uids), ...flags },
      idempotencyKey: this.idempotencyKey(),
    });
  }

  async moveMail(ctx: Ctx, mailboxId: string, folder: string, uids: number[], to: string): Promise<void> {
    await this.transport().json({
      method: "POST",
      path: `/mail/${mailbox(mailboxId)}/move`,
      key: ctx.key,
      body: { folder: mailFolder(folder), uids: mailUids(uids), to: to === "trash" ? "trash" : mailFolder(to) },
      idempotencyKey: this.idempotencyKey(),
    });
  }

  async sendMail(ctx: Ctx, mailboxId: string, input: MailSendInput, idempotencyKey?: string): Promise<MailSent> {
    const to = recipients(input.to, "to", true);
    const cc = recipients(input.cc, "cc", false);
    const bcc = recipients(input.bcc, "bcc", false);
    const subject = input.subject.replace(/[\r\n]+/g, " ").trim();
    if (subject.length > MAIL_MAX_SUBJECT) throw new CcError("invalid", { fields: { subject: "too_long" } });
    if (input.text.length > MAIL_MAX_TEXT) throw new CcError("invalid", { fields: { text: "too_long" } });
    const files = input.attachments ?? [];
    if (files.length > MAIL_MAX_ATTACHMENTS) throw new CcError("invalid", { fields: { attachments: "too_many" } });
    if (files.reduce((n, f) => n + f.data.byteLength, 0) > MAIL_SEND_MAX_BYTES) throw new CcError("too_large");
    const inReplyTo = input.inReplyTo && input.inReplyTo.length <= 998 && !/[\r\n]/.test(input.inReplyTo) ? input.inReplyTo : undefined;
    const raw = await this.transport().json({
      method: "POST",
      path: `/mail/${mailbox(mailboxId)}/send`,
      key: ctx.key,
      body: {
        to,
        cc,
        bcc,
        subject,
        text: input.text,
        ...(inReplyTo ? { inReplyTo } : {}),
        attachments: files.map((f) => ({
          filename: f.filename,
          contentType: f.contentType,
          base64: Buffer.from(f.data).toString("base64"),
        })),
      },
      idempotencyKey: this.idempotencyKey(idempotencyKey),
    });
    return this.parse(mailSentSchema, raw);
  }

  async getActivity(): Promise<never> { return notAvailable(); }
  async getApprovals(): Promise<never> { return notAvailable(); }
  async respondApproval(): Promise<never> { return notAvailable(); }
}
