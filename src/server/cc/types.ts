/**
 * Typen der Kunden-Schnittstelle des Control Centers (`/api/portal/v1`).
 *
 * Quelle 1 (gilt): docs/KUNDENPANEL-SCHNITTSTELLE.md, Stand „15.11.2026, nachts“ – gebaut sind
 *   Einladung, /me, /projects, alle lesenden Endpunkte, Chat, Dateien und die Passwort-Mail.
 * Quelle 2 (⏳ = im Control Center noch nicht gebaut): docs/VORGABE-CONTROL-CENTER.md bzw.
 *   docs/PANEL-DATENMODELL.md – Angebote, Freigaben, App-Nutzung, Aktivität, Anfragen („Dodaci“),
 *   Fehlermeldungen („Prijava greške“).
 *   Diese Teile liefert vorerst nur der Adapter „mock“.
 *
 * Die Oberfläche arbeitet NUR mit diesen Typen. Regeln: Geld in Cent (`…Cents` + `currency`),
 * Zeitpunkte ISO 8601 UTC (Anzeige in Europe/Podgorica), Tage `JJJJ-MM-TT` (Montenegro; nur
 * Besucher-Tage sind UTC-Tage), Prozent 0–100 oder `null`. `null` heißt „nicht eingerichtet /
 * keine Daten“ und wird NIE als 0 angezeigt. Unbekannte Felder werden ignoriert.
 */
import type { Lang } from "@/lib/langs";

export type { Lang };
/** `JJJJ-MM-TT` */
export type Day = string;
/** ISO 8601 in UTC, z. B. `2026-11-15T19:00:00.000Z` */
export type Timestamp = string;
export type ProjectType =
  | "website"
  | "ios_app"
  | "android_app"
  | "web_app"
  | "api"
  | "database"
  | "software"
  | "other";
export interface Count {
  name: string;
  count: number;
}

// ---- Wer ist angemeldet, was gibt es -------------------------------------------------------
export interface PortalFeatures {
  websites: boolean;
  visitors: boolean;
  uptime: boolean;
  domains: boolean;
  apps: boolean;
  invoices: boolean;
  reports: boolean;
  chat: boolean;
  files: boolean;
  /** ⏳ die folgenden drei sind im Control Center vorerst immer false */
  offers: boolean;
  approvals: boolean;
  activity: boolean;
  /** ⏳ „Dodaci“: Zusätze und Änderungen anfragen. Fehlt im Control Center noch → gilt als false. */
  requests?: boolean;
  /** ⏳ „Prijava greške“: Fehler melden mit Stand. Fehlt im Control Center noch → gilt als false. */
  issues?: boolean;
  /** „E-pošta“: Postfächer auf der Kunden-Domain (Schnittstelle 3d). Fehlt → gilt als false. */
  mail?: boolean;
}
export interface PortalPreferences {
  emailNotifications: boolean;
  language: Lang;
}
export interface PortalCustomer {
  /** z. B. „K-0007“ */
  number: string;
  name: string;
  language: Lang;
}
export interface PortalMe {
  customer: PortalCustomer;
  user: { id: string; name: string; email: string };
  projects: Array<{ id: string; name: string; type: ProjectType; domain: string | null }>;
  /** Menü danach bauen, leere Bereiche ausblenden */
  features: PortalFeatures;
  preferences: PortalPreferences;
  /** Kundenschlüssel laufen nicht ab; gesperrt wird im Control Center */
  key: { name: string; expiresAt: Timestamp | null };
}

// ---- Startseite -----------------------------------------------------------------------------
export interface PortalOverview {
  asOf: Timestamp;
  /** down = eine Website nicht erreichbar · warning = Domain/SSL läuft in ≤ 14 Tagen ab */
  status: "ok" | "warning" | "down";
  websites: { total: number; up: number; down: Array<{ name: string; since: Timestamp | null }> };
  uptime30dPercent: number | null;
  /** UTC-Tage, stündlich aktualisiert; null = keine Zählung */
  visitors: { today: number; last7Days: number; previous7Days: number; last30Days: number; euExcluded: boolean } | null;
  /** null = noch keine Rechnung */
  invoices: { openCount: number; openCents: number; overdueCount: number; currency: string } | null;
  nextExpiry: { kind: "domain" | "ssl"; name: string; date: Day; days: number } | null;
  nextMaintenance: { project: string; title: string | null; startsAt: Timestamp } | null;
  /** ungelesene Nachrichten von ApexStack */
  chat?: { unread: number } | null;
  /** ⏳ */
  offers?: { openCount: number } | null;
  /** ⏳ */
  approvals?: { pendingCount: number } | null;
  /** ⏳ openCount = Anfragen im Stand „offered“ (Angebot liegt vor, wartet auf den Kunden); fehlt = null */
  requests?: { openCount: number } | null;
  /** ⏳ openCount = Fehlermeldungen im Stand „reported“ oder „in_progress“ (warten auf ApexStack); fehlt = null */
  issues?: { openCount: number } | null;
}

// ---- Projekte mit Stand ---------------------------------------------------------------------
/** ergibt sich aus dem Projektstatus; „betreut“ zählt als live. Feiner: progressPercent und nextStep. */
export type ProjectStage = "planning" | "development" | "live" | "paused";
export interface PortalProject {
  id: string;
  name: string;
  type: ProjectType;
  /** ⏳ interne App/Software nur für den Kunden selbst (wird nie in einem Store veröffentlicht) */
  internal?: boolean | null;
  domain: string | null;
  /** „Name im Panel“, von Leo gepflegt; null/fehlt = `name` anzeigen. Gleicher Name = eine App-Gruppe. */
  customerName?: string | null;
  /** Website: https://<domain> · App: Store-Link, sobald veröffentlicht */
  liveUrl: string | null;
  stage: ProjectStage;
  progressPercent: number | null;
  nextStep: { text: string; waitingFor: "customer" | "apexstack"; dueDate: Day | null } | null;
  updatedAt: Timestamp;
}
export interface PortalProjects {
  items: PortalProject[];
}

// ---- Websites, Erreichbarkeit ---------------------------------------------------------------
export interface PortalWebsites {
  items: Array<{
    projectId: string;
    name: string;
    domain: string;
    /** ohne Zugangsdaten */
    url: string | null;
    status: "up" | "down" | "unknown";
    downSince: Timestamp | null;
    uptime30dPercent: number | null;
    avgLatencyMs: number | null;
    /** null = keine Besucherzählung (≠ 0) */
    visits7d: number | null;
    /** PageSpeed, Handy, 0–100 */
    speed: { performance: number | null; seo: number | null; measuredAt: Timestamp } | null;
  }>;
}
/** days 7–90, Standard 30 */
export interface PortalUptime {
  days: number;
  monitors: Array<{
    id: string;
    name: string;
    url: string;
    uptimePercent: number | null;
    avgLatencyMs: number | null;
    daily: Array<{ day: Day; uptimePercent: number | null }>;
    /** ⏳ zu welchem Projekt der Monitor gehört */
    projectId?: string | null;
    /** ⏳ Website oder Technik im Hintergrund; fehlt → aus Projekt/Domain abgeleitet */
    kind?: "website" | "system" | null;
  }>;
  /** neueste zuerst, max. 200; endedAt null = läuft noch */
  incidents: Array<{ monitor: string; startedAt: Timestamp; endedAt: Timestamp | null; minutes: number | null }>;
}

// ---- Besucher (Cloudflare Web Analytics, ohne Cookies, ohne Bots) ----------------------------
/** days 7–180 */
export interface PortalVisitors {
  days: number;
  sites: Array<{
    siteId: string;
    host: string;
    projectId: string | null;
    euExcluded: boolean;
    totals: { visits: number; pageViews: number; visitsPrev: number; pageViewsPrev: number };
    /** UTC-Tage, lückenlos, ältester zuerst */
    daily: Array<{ day: Day; visits: number; pageViews: number }>;
  }>;
}
/** letzte 7 Tage */
export interface PortalVisitorDetail {
  siteId: string;
  host: string;
  euExcluded: boolean;
  period: { from: Day; to: Day } | null;
  visits: number;
  pageViews: number;
  topPages: Count[];
  countries: Count[];
  /** "" = direkt */
  referrers: Count[];
  devices: Count[];
  browsers: Count[];
  loadTimeMs: { p50: number | null; p75: number | null };
  updatedAt: Timestamp | null;
}
/** heute bis jetzt gegen gestern bis zur gleichen Uhrzeit (Montenegro-Zeit) */
export interface PortalVisitorsToday {
  date: Day | null;
  /** z. B. „20:00“ */
  until: string | null;
  source: "live" | "stored";
  total: number;
  totalBefore: number;
  sites: Array<{
    siteId: string;
    host: string;
    visits: number;
    pageViews: number;
    visitsBefore: number;
    euExcluded: boolean;
  }>;
}

// ---- Domains, Wartungen ---------------------------------------------------------------------
export interface PortalDomains {
  items: Array<{ name: string; expiresAt: Day | null; sslValidTo: Timestamp | null; daysLeft: number | null }>;
}
/** geplante Wartungen und die der letzten 90 Tage */
export interface PortalMaintenance {
  upcoming: Array<{
    project: string;
    title: string | null;
    status: "scheduled" | "active";
    startsAt: Timestamp;
    endsAt: Timestamp | null;
  }>;
  past: Array<{
    project: string;
    title: string | null;
    status: "completed" | "failed";
    startsAt: Timestamp;
    endsAt: Timestamp | null;
  }>;
}

// ---- Apps -----------------------------------------------------------------------------------
/**
 * Weg einer App in den Store, in einfachen Schritten. Das Control Center übersetzt die Zustände
 * von App Store Connect und Google Play in diese Liste (⏳).
 * rejected = Apple/Google wollen Änderungen · removed = aus dem Store genommen.
 */
export type AppStoreState = "development" | "testing" | "in_review" | "approved" | "rejected" | "live" | "removed";
export interface AppStoreInfo {
  state: AppStoreState;
  /** seit wann in diesem Zustand */
  since: Timestamp | null;
  /** Version, um die es geht (bei einem Update: die neue) */
  version: string | null;
  /** geplante Veröffentlichung (bei approved) */
  releaseAt: Timestamp | null;
  /** gerade im Store; null = noch nie veröffentlicht */
  liveVersion: string | null;
  liveSince: Timestamp | null;
}
export interface AppReview {
  rating: 1 | 2 | 3 | 4 | 5;
  title: string | null;
  text: string | null;
  date: Timestamp;
  version: string | null;
  country: string | null;
}
export interface PortalApp {
  appId: string;
  projectId: string | null;
  name: string;
  platform: "ios" | "android";
  version: string | null;
  /** false = noch Testphase */
  published: boolean;
  /** Durchschnitt der letzten 12 Monate */
  rating: number | null;
  ratingCount: number;
  storeUrl: string | null;
  /** ⏳ null = keine Zahlen (z. B. Testphase) */
  downloads?: { last30Days: number; previous30Days: number; total: number | null } | null;
  /** ⏳ null = nicht messbar */
  activeDevices?: { last7Days: number; last30Days: number } | null;
  /** ⏳ gemeinsamer Name für iOS und Android derselben App (z. B. „Aplikacija za vozače“) */
  group?: string | null;
  /** ⏳ store = wird in App Store/Google Play veröffentlicht · internal = nur für den Kunden, nie im Store */
  distribution?: "store" | "internal" | null;
  /** ⏳ Weg in den Store; fehlt → aus `published` abgeleitet (siehe logic.ts) */
  store?: AppStoreInfo | null;
  /** ⏳ höchstens 3, neueste zuerst, ohne Namen der Verfasser */
  latestReviews?: AppReview[];
}
export interface PortalApps {
  items: PortalApp[];
}
/** days 7–180, ältester Tag zuerst, ohne heute; downloads null = keine Berichte für diese App */
export interface PortalAppUsage {
  days: number;
  apps: Array<{
    appId: string;
    name: string;
    platform: "ios" | "android";
    daily: Array<{ day: Day; downloads: number | null; activeDevices: number | null }>;
  }>;
}
/** ⏳ Zahlen aus dem Geschäft des Kunden */
export interface PortalActivity {
  days: number;
  projects: Array<{
    projectId: string;
    project: string;
    metrics: Array<{
      /** bekannte Schlüssel (rides, orders, fault_reports, requests) übersetzt das Panel */
      key: string;
      /** Ersatztext in der Kundensprache für unbekannte Schlüssel */
      name: string;
      total: number;
      totalPrevious: number;
      daily: Array<{ day: Day; value: number }>;
    }>;
  }>;
}

// ---- Geld -----------------------------------------------------------------------------------
export interface PortalInvoice {
  /** auch für das PDF: /invoices/:number/pdf */
  number: string;
  issueDate: Day;
  dueDate: Day;
  /** Entwürfe kommen nie */
  status: "open" | "partially_paid" | "paid" | "overdue" | "cancelled";
  totalCents: number;
  paidCents: number;
  currency: string;
  project: string | null;
}
export interface PortalInvoices {
  items: PortalInvoice[];
}
/** ⏳ */
export interface PortalOffer {
  number: string;
  date: Day;
  validUntil: Day | null;
  status: "sent" | "accepted" | "declined" | "expired";
  totalCents: number;
  currency: string;
  project: string | null;
  title: string | null;
  acceptedAt: Timestamp | null;
  acceptedBy: string | null;
  /** ⏳ Angebot zu einer Anfrage aus „Dodaci“ (→ PortalRequest.id); fehlt/null = ohne Anfrage */
  requestId?: string | null;
  /**
   * ⏳ Geschenk („Poklon“): Der Kunde zahlt nichts, `totalCents` ist 0, und es entsteht nie eine
   * Rechnung (`invoiceNumber` bleibt null). Fehlt = kein Geschenk.
   */
  gift?: boolean;
  /** ⏳ nur bei Geschenken: regulärer Wert der Positionen (zum Durchstreichen); fehlt/null = ohne Wert */
  valueCents?: number | null;
  /**
   * ⏳ Text von ApexStack zum Angebot: was gemacht wird und warum es so viel kostet. Reiner Text,
   * Zeilenumbrüche zählen. Das Panel zeigt ihn in der Karte über dem Betrag; fehlt/null = kein Text.
   */
  description?: string | null;
  /**
   * ⏳ Rechnung zum angenommenen Angebot (→ /invoices/:number). Sie entsteht erst, wenn ApexStack sie
   * im Control Center bestätigt hat; fehlt/null = (noch) keine.
   */
  invoiceNumber?: string | null;
}
/** ⏳ */
export interface PortalOffers {
  items: PortalOffer[];
}
/** „2026-11“, neueste zuerst: laufender Monat zurück bis zum Kundenbeginn, höchstens 25 */
export interface PortalReports {
  months: string[];
}
/**
 * Monatsbericht als JSON. Der genaue Aufbau ist in der Schnittstelle noch nicht beschrieben
 * (nur: sichtbare Projekte, ohne Fehlertexte, `customer`). Bis dahin offen gehalten.
 */
export interface PortalReport {
  customer: PortalCustomer;
  [field: string]: unknown;
}

// ---- Chat (ein Gespräch je Kunde) -----------------------------------------------------------
export interface ChatMessage {
  /** fortlaufende Zahl als Text – Reihenfolge und Zeiger für before/after */
  id: string;
  at: Timestamp;
  from: "customer" | "apexstack";
  /** Panel-Benutzer bzw. Vorname bei ApexStack („Leo“) */
  authorName: string;
  /** höchstens 4000 Zeichen, Zeilenumbrüche erlaubt; leer, wenn nur Dateien */
  text: string;
  attachments: Array<{ fileId: string; name: string; sizeBytes: number; mime: string }>;
}
/** NEUESTE zuerst; ältere über `before` */
export interface PortalChat {
  items: ChatMessage[];
  hasMore: boolean;
}
/** Nachrichten nach `after`, ÄLTESTE zuerst, höchstens 100; ohne `after` die letzten 100 */
export interface PortalChatUpdates {
  items: ChatMessage[];
  /** Nachrichten von ApexStack, die noch ungelesen sind */
  unread: number;
  /** höchste ID einer Kunden-Nachricht, die ApexStack gelesen hat */
  readUpTo: string | null;
}

// ---- Dateien --------------------------------------------------------------------------------
export type FileCategory = "material" | "design" | "document" | "other";
export interface PortalFile {
  id: string;
  name: string;
  sizeBytes: number;
  mime: string;
  uploadedAt: Timestamp;
  uploadedBy: "customer" | "apexstack";
  uploaderName: string;
  projectId: string | null;
  category: FileCategory;
}
/** neueste zuerst */
export interface PortalFiles {
  items: PortalFile[];
}

// ---- Freigaben (⏳) --------------------------------------------------------------------------
export interface PortalApproval {
  id: string;
  projectId: string;
  project: string;
  title: string;
  description: string | null;
  previewUrl: string | null;
  files: Array<{ fileId: string; name: string }>;
  status: "pending" | "approved" | "changes_requested";
  requestedAt: Timestamp;
  respondedAt: Timestamp | null;
  respondedBy: string | null;
  comment: string | null;
}
export interface PortalApprovals {
  items: PortalApproval[];
}

// ---- Gespräch zum Ticket (Fassung 12): ein Faden je Störung/Anfrage -------------------------
/**
 * Eine Nachricht im Gespräch zu einem Ticket (Störung oder Anfrage). Älteste zuerst.
 * from = wer geschrieben hat; „apexstack“ ist immer der automatische Assistent bzw. das Team,
 * nie „Leo“ persönlich (EU-KI-Verordnung Art. 50). authorName bei apexstack stets „ApexStack“.
 */
export interface TicketMessage {
  id: string;
  at: Timestamp;
  from: "customer" | "apexstack";
  authorName: string;
  text: string;
}

// ---- Anfragen „Dodaci“: Zusätze und Änderungen (⏳) ------------------------------------------
/**
 * sent = wartet auf ApexStack · offered = Angebot liegt vor (offerNumber) · accepted = Angebot
 * angenommen bzw. von ApexStack kostenlos angenommen (gift, ohne Angebot) · declined = von ApexStack
 * abgelehnt bzw. Angebot abgelaufen/abgelehnt · closed = vom Kunden zurückgezogen
 */
export type RequestStatus = "sent" | "offered" | "accepted" | "declined" | "closed";
/** Arbeitsstand einer angenommenen Anfrage: open = noch nicht begonnen · in_progress = in Arbeit · done = fertig */
export type RequestWork = "open" | "in_progress" | "done";
export interface PortalRequest {
  /** URL-sicher: ^[A-Za-z0-9_-]{1,64}$ */
  id: string;
  /** Kennung, die Kunde und ApexStack gemeinsam benutzen (z. B. „Z-2026-0007“); fehlt = null */
  ref: string | null;
  projectId: string;
  project: string;
  /** code = Katalog-Kennung des Panels · title = Titel in der Sprache des Kunden beim Absenden */
  items: Array<{ code: string; title: string }>;
  /** Text des Kunden, höchstens 2000 Zeichen */
  note: string | null;
  /** vorher über POST /files hochgeladen, höchstens 10 */
  files: Array<{ fileId: string; name: string }>;
  status: RequestStatus;
  createdAt: Timestamp;
  createdBy: string;
  /** → /offers/:number */
  offerNumber: string | null;
  /** Rechnung, sobald ApexStack sie nach der Annahme bestätigt hat → /invoices/:number; bis dahin null */
  invoiceNumber: string | null;
  /**
   * Kostenlos: Das Angebot zur Anfrage ist ein Geschenk („Poklon“) – oder ApexStack hat die Anfrage
   * ohne Angebot kostenlos angenommen (dann `accepted` mit `offerNumber` null). In beiden Fällen
   * kommt nie eine Rechnung. Fehlt = false.
   */
  gift: boolean;
  /** kurze Antwort von ApexStack (z. B. Grund einer Ablehnung) */
  reply: string | null;
  /**
   * Arbeitsstand, den ApexStack im Control Center setzt – nur im Stand `accepted`, sonst null.
   * Fehlt das Feld oder ist der Wert unbekannt, gilt null (das Panel zeigt dann nur „angenommen“).
   */
  work: RequestWork | null;
  /** Gespräch zu dieser Anfrage, älteste zuerst. Fehlt es, gilt eine leere Liste. */
  messages: TicketMessage[];
  /** true, solange der Kunde hier antworten darf (offen, noch nicht abgeschlossen). Fehlt = false. */
  canMessage: boolean;
}
/** neueste zuerst */
export interface PortalRequests {
  items: PortalRequest[];
}
/** Eingabe für POST /requests: 1–8 items, note ≤ 2000, fileIds ≤ 10 (alle vom selben Kunden) */
export interface RequestInput {
  /** ein im Panel sichtbares Projekt dieses Kunden */
  projectId: string;
  items: Array<{ code: string; title: string }>;
  note?: string | null;
  fileIds?: string[];
}

// ---- Fehlermeldungen „Prijava greške“ (⏳) ---------------------------------------------------
/** Einschätzung des Kunden: blokira rad · smeta · sitnica */
export type IssueSeverity = "blocking" | "annoying" | "minor";
/**
 * reported = gemeldet, wartet auf ApexStack · in_progress = wird behoben · resolved = behoben ·
 * rejected = kein Fehler / nicht nachvollziehbar (mit reply)
 */
export type IssueStatus = "reported" | "in_progress" | "resolved" | "rejected";
export interface PortalIssue {
  /** URL-sicher: ^[A-Za-z0-9_-]{1,64}$ */
  id: string;
  projectId: string;
  project: string;
  /** kurzer Titel des Kunden, 3–120 Zeichen */
  title: string;
  /** was passiert, was erwartet wurde; 10–4000 Zeichen */
  description: string;
  /** wo es auftritt (Adresse der Seite, Bildschirm in der App), höchstens 300 Zeichen */
  where: string | null;
  severity: IssueSeverity;
  /** Screenshots, vorher über POST /files hochgeladen, höchstens 10 */
  files: Array<{ fileId: string; name: string }>;
  status: IssueStatus;
  createdAt: Timestamp;
  createdBy: string;
  /** letzte Änderung des Stands */
  updatedAt: Timestamp;
  resolvedAt: Timestamp | null;
  /** kurze Antwort von ApexStack zum Stand */
  reply: string | null;
  /** Gespräch zu dieser Störung, älteste zuerst. Fehlt es, gilt eine leere Liste. */
  messages: TicketMessage[];
  /** true, solange der Kunde hier antworten darf (gemeldet oder in Arbeit). Fehlt = false. */
  canMessage: boolean;
}
/** offene zuerst (reported, in_progress), dann neueste zuerst */
export interface PortalIssues {
  items: PortalIssue[];
}
/** Eingabe für POST /issues */
export interface IssueInput {
  /** ein im Panel sichtbares Projekt dieses Kunden */
  projectId: string;
  title: string;
  description: string;
  where?: string | null;
  severity: IssueSeverity;
  fileIds?: string[];
}

// ---- Einladung (Dienstschlüssel, ohne Sitzung) -----------------------------------------------
export interface InvitationInfo {
  customer: { name: string; language: Lang };
  /** steht fest – die Einladung gilt für genau diese Adresse */
  email: string;
  /** Name der eingeladenen Person, falls beim Einladen eingetragen */
  name: string | null;
  /** immer false: die Adresse wird nur angezeigt */
  allowEmailChange: boolean;
  expiresAt: Timestamp;
}
export interface InvitationRedeemed {
  /** Kennung des Panel-Benutzers im Control Center */
  userId: string;
  /** Kundenschlüssel „cpk_…“ – kommt nur hier, genau einmal */
  key: string;
  customer: PortalCustomer;
}

// ---- Dateien, die durchgereicht werden (PDF, Download) ---------------------------------------
export interface BinaryFile {
  name: string;
  mime: string;
  data: Uint8Array;
}
/** 25 MB; jpg, jpeg, png, webp, heic, heif, svg, pdf, docx, xlsx, txt, zip – die Endung muss zum Inhalt passen */
export interface UploadInput {
  name: string;
  mime: string;
  data: Uint8Array;
  /** ein im Panel sichtbares Projekt dieses Kunden */
  projectId?: string | null;
  /** Vorgabe: material */
  category?: FileCategory;
  /** für Wiederholungen derselben Aktion (sonst erzeugt der Adapter einen frischen) */
  idempotencyKey?: string;
}

// ---- E-pošta (Schnittstelle Abschnitt 3d) ---------------------------------------------------
// Postfächer auf den Domains des Kunden. Das Control Center liest per IMAP und sendet per SMTP; das
// Panel sieht nie Server, Anmeldenamen oder Passwörter.

export type MailSpecialUse = "inbox" | "sent" | "drafts" | "trash" | "junk" | "archive" | "flagged";

export interface PortalMailbox {
  id: string;
  address: string;
  displayName: string | null;
  /** letzter Stand der Verbindung (nur Hinweis – Fehlertexte sieht nur Leo) */
  status: "ok" | "error" | "unknown";
}
export interface PortalMailboxes {
  items: PortalMailbox[];
}

export interface MailFolder {
  path: string;
  name: string;
  specialUse: MailSpecialUse | null;
  total: number;
  unseen: number;
}
export interface MailFolders {
  items: MailFolder[];
}

export interface MailAddress {
  name: string | null;
  address: string;
}

export interface MailListItem {
  uid: number;
  subject: string;
  from: MailAddress | null;
  to: MailAddress[];
  date: Timestamp | null;
  seen: boolean;
  flagged: boolean;
  hasAttachments: boolean;
  preview: string;
  sizeBytes: number;
}
export interface MailList {
  folder: string;
  total: number;
  page: number;
  pageSize: number;
  items: MailListItem[];
}

export interface MailAttachmentInfo {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  inline: boolean;
}

export interface MailMessage {
  uid: number;
  folder: string;
  subject: string;
  from: MailAddress | null;
  to: MailAddress[];
  cc: MailAddress[];
  replyTo: MailAddress[];
  date: Timestamp | null;
  messageId: string | null;
  seen: boolean;
  flagged: boolean;
  /** vom Control Center bereinigtes HTML; externe Bilder nur auf Wunsch */
  html: string | null;
  text: string | null;
  hasRemoteImages: boolean;
  attachments: MailAttachmentInfo[];
}

export interface MailListQuery {
  folder: string;
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface MailSendInput {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  /** Message-ID der Mail, auf die geantwortet wird */
  inReplyTo?: string;
  attachments?: Array<{ filename: string; contentType: string; data: Uint8Array }>;
}
export interface MailSent {
  sent: true;
  savedToSent: boolean;
}
