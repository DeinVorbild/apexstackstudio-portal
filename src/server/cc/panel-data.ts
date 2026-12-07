import type { Secret } from "../crypto";
import type {
  BinaryFile,
  MailFolders,
  MailList,
  MailListQuery,
  MailMessage,
  MailSendInput,
  MailSent,
  PortalMailboxes,
  ChatMessage,
  InvitationInfo,
  InvitationRedeemed,
  IssueInput,
  Lang,
  PortalActivity,
  PortalApproval,
  PortalApprovals,
  PortalAppUsage,
  PortalApps,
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
 * Für wen eine Abfrage gilt. Der Kunde ergibt sich ALLEIN aus dem Kundenschlüssel des
 * angemeldeten Benutzers – es gibt keinen Parameter „Kunde“. Beide Werte holt `panelFor()`
 * (./client.ts) aus der Sitzung auf dem Server, nie aus einer Anfrage des Browsers.
 */
export interface Ctx {
  /** Kundenschlüssel cpk_… (entschlüsselt, nur im Arbeitsspeicher, nie im Protokoll) */
  key: Secret;
  /** Kennung des Panel-Kontos (users.id) – nur für den Zwischenspeicher, nie für Rechte */
  userId: string;
}

/**
 * Fester Satz von Funktionen der Datenschicht – je Endpunkt der Schnittstelle genau eine.
 * Es gibt bewusst keinen allgemeinen Durchreicher: Was hier nicht steht, kann das Panel nicht
 * abfragen. Adapter: „mock“ (Beispieldaten, alles vorhanden) und „portalV1“ (Control Center).
 */
export interface PanelData {
  // Dienstschlüssel cps_… (ohne Sitzung): Einladung und Passwort-Mail
  lookupInvitation(token: string): Promise<InvitationInfo>;
  redeemInvitation(token: string, email: string, name: string): Promise<InvitationRedeemed>;
  /**
   * Das Control Center verschickt die Passwort-Mail in der Sprache des Benutzers. `ccUserId` ist
   * dessen Kennung im Control Center; `link` muss mit der Adresse des Panels beginnen. Den Token
   * im Link erzeugt und prüft das Panel. Höchstens 3 je Benutzer und Stunde.
   */
  sendPasswordResetMail(ccUserId: string, link: string): Promise<void>;

  // Lesen – im Control Center gebaut
  getMe(ctx: Ctx): Promise<PortalMe>;
  getOverview(ctx: Ctx): Promise<PortalOverview>;
  getProjects(ctx: Ctx): Promise<PortalProjects>;
  getWebsites(ctx: Ctx): Promise<PortalWebsites>;
  /** days 7–90 */
  getUptime(ctx: Ctx, days: number): Promise<PortalUptime>;
  /** days 7–180 */
  getVisitors(ctx: Ctx, days: number): Promise<PortalVisitors>;
  getVisitorDetail(ctx: Ctx, siteId: string): Promise<PortalVisitorDetail>;
  getVisitorsToday(ctx: Ctx): Promise<PortalVisitorsToday>;
  getDomains(ctx: Ctx): Promise<PortalDomains>;
  getMaintenance(ctx: Ctx): Promise<PortalMaintenance>;
  getApps(ctx: Ctx): Promise<PortalApps>;
  getInvoices(ctx: Ctx): Promise<PortalInvoices>;
  getInvoicePdf(ctx: Ctx, number: string): Promise<BinaryFile>;
  getReports(ctx: Ctx): Promise<PortalReports>;
  getReport(ctx: Ctx, month: string): Promise<PortalReport>;
  getReportPdf(ctx: Ctx, month: string, lang: Lang): Promise<BinaryFile>;
  /** neueste zuerst; ältere über `before`; limit 1–100 (Vorgabe 50) */
  getChat(ctx: Ctx, before?: string, limit?: number): Promise<PortalChat>;
  /** älteste zuerst, höchstens 100; ohne `after` die letzten 100 */
  getChatUpdates(ctx: Ctx, after?: string | null): Promise<PortalChatUpdates>;
  getFiles(ctx: Ctx, projectId?: string): Promise<PortalFiles>;
  downloadFile(ctx: Ctx, id: string): Promise<BinaryFile>;

  // Lesen – ⏳ im Control Center noch offen
  /** days 7–180 */
  getAppUsage(ctx: Ctx, days: number): Promise<PortalAppUsage>;
  /** days 7–180 */
  getActivity(ctx: Ctx, days: number): Promise<PortalActivity>;
  getOffers(ctx: Ctx): Promise<PortalOffers>;
  getOfferPdf(ctx: Ctx, number: string): Promise<BinaryFile>;
  getApprovals(ctx: Ctx): Promise<PortalApprovals>;
  /** Anfragen „Dodaci“ (Zusätze und Änderungen), neueste zuerst */
  getRequests(ctx: Ctx): Promise<PortalRequests>;
  /** Fehlermeldungen „Prijava greške“, offene zuerst, dann neueste zuerst */
  getIssues(ctx: Ctx): Promise<PortalIssues>;

  // Schreiben – gebaut. Jeder POST trägt einen Idempotency-Key: Wird dieselbe Aktion wiederholt
  // (doppelter Klick, erneuter Versuch nach Zeitlimit), gibt die Oberfläche denselben Schlüssel mit.
  updatePreferences(ctx: Ctx, patch: Partial<PortalPreferences>): Promise<PortalPreferences>;
  /** Text oder Datei, höchstens 10 Dateien (vorher mit uploadFile hochladen) */
  sendChatMessage(ctx: Ctx, text: string, fileIds?: string[], idempotencyKey?: string): Promise<ChatMessage>;
  /** markiert Nachrichten von ApexStack bis einschließlich `upTo` als gelesen */
  markChatRead(ctx: Ctx, upTo: string): Promise<void>;
  uploadFile(ctx: Ctx, input: UploadInput): Promise<PortalFile>;

  // Schreiben – ⏳ offen
  acceptOffer(ctx: Ctx, number: string): Promise<PortalOffer>;
  respondApproval(ctx: Ctx, id: string, decision: "approve" | "changes", comment?: string): Promise<PortalApproval>;
  /** legt eine Anfrage im Stand „sent“ an; fremdes Projekt oder fremde Datei → not_found */
  createRequest(ctx: Ctx, input: RequestInput, idempotencyKey?: string): Promise<PortalRequest>;
  /** zieht eine Anfrage zurück (→ „closed“); nur aus dem Stand „sent“, sonst conflict */
  withdrawRequest(ctx: Ctx, id: string): Promise<PortalRequest>;
  /** legt eine Fehlermeldung im Stand „reported“ an; fremdes Projekt oder fremde Datei → not_found */
  createIssue(ctx: Ctx, input: IssueInput, idempotencyKey?: string): Promise<PortalIssue>;
  /** „Još ne radi“: öffnet eine Meldung wieder (→ „reported“); nur aus „resolved“ oder „rejected“, sonst conflict */
  reopenIssue(ctx: Ctx, id: string, comment: string): Promise<PortalIssue>;
  /** schreibt eine Kunden-Antwort ins Gespräch zur Anfrage (1–2000 Zeichen); abgeschlossen → conflict, fremd → not_found */
  sendRequestMessage(ctx: Ctx, id: string, text: string, idempotencyKey?: string): Promise<PortalRequest>;
  /** schreibt eine Kunden-Antwort ins Gespräch zur Störung (1–2000 Zeichen); abgeschlossen → conflict, fremd → not_found */
  sendIssueMessage(ctx: Ctx, id: string, text: string, idempotencyKey?: string): Promise<PortalIssue>;

  // E-pošta (Schnittstelle 3d). Nie zwischengespeichert: Postfächer ändern sich laufend.
  // Fremdes oder verborgenes Postfach → not_found; Mailserver nicht erreichbar → mail_unavailable.
  getMailboxes(ctx: Ctx): Promise<PortalMailboxes>;
  getMailFolders(ctx: Ctx, mailboxId: string): Promise<MailFolders>;
  /** neueste zuerst; page ab 1, pageSize 10–100 (Vorgabe 50) */
  getMailMessages(ctx: Ctx, mailboxId: string, query: MailListQuery): Promise<MailList>;
  /** Öffnen markiert die Nachricht im Postfach als gelesen */
  getMailMessage(ctx: Ctx, mailboxId: string, folder: string, uid: number, remoteImages: boolean): Promise<MailMessage>;
  downloadMailAttachment(ctx: Ctx, mailboxId: string, folder: string, uid: number, attachmentId: string): Promise<BinaryFile>;
  setMailFlags(ctx: Ctx, mailboxId: string, folder: string, uids: number[], flags: { seen?: boolean; flagged?: boolean }): Promise<void>;
  /** `to`: Ordnerpfad oder „trash“ (Papierkorb des Postfachs) */
  moveMail(ctx: Ctx, mailboxId: string, folder: string, uids: number[], to: string): Promise<void>;
  sendMail(ctx: Ctx, mailboxId: string, input: MailSendInput, idempotencyKey?: string): Promise<MailSent>;
}

/** Namen der Funktionen, die eine Sitzung brauchen (alles außer denen mit Dienstschlüssel). */
export type SessionFunction = Exclude<
  keyof PanelData,
  "lookupInvitation" | "redeemInvitation" | "sendPasswordResetMail"
>;

export const SESSION_FUNCTIONS: readonly SessionFunction[] = [
  "getMe",
  "getOverview",
  "getProjects",
  "getWebsites",
  "getUptime",
  "getVisitors",
  "getVisitorDetail",
  "getVisitorsToday",
  "getDomains",
  "getMaintenance",
  "getApps",
  "getInvoices",
  "getInvoicePdf",
  "getReports",
  "getReport",
  "getReportPdf",
  "getAppUsage",
  "getActivity",
  "getOffers",
  "getOfferPdf",
  "getChat",
  "getChatUpdates",
  "getFiles",
  "downloadFile",
  "getApprovals",
  "getRequests",
  "getIssues",
  "updatePreferences",
  "sendChatMessage",
  "markChatRead",
  "uploadFile",
  "acceptOffer",
  "respondApproval",
  "createRequest",
  "withdrawRequest",
  "createIssue",
  "reopenIssue",
  "sendRequestMessage",
  "sendIssueMessage",
  "getMailboxes",
  "getMailFolders",
  "getMailMessages",
  "getMailMessage",
  "downloadMailAttachment",
  "setMailFlags",
  "moveMail",
  "sendMail",
];

type DropCtx<F> = F extends (ctx: Ctx, ...args: infer A) => infer R ? (...args: A) => R : never;

/** Dieselben Funktionen, fest an einen angemeldeten Benutzer gebunden – ohne `ctx`-Parameter. */
export type BoundPanelData = { [K in SessionFunction]: DropCtx<PanelData[K]> };
