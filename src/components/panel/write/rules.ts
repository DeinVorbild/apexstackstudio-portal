/**
 * Regeln der Bereiche zum Mitmachen (Chat, Dateien, Freigaben, Anfragen „Dodaci“, Fehlermeldungen
 * „Prijava greške“) – reine Zahlen und Prüfungen ohne Server-Module, damit Browser und Route-Handler
 * dieselben benutzen.
 * Quelle: docs/KUNDENPANEL-SCHNITTSTELLE.md, Abschnitte 1, 3a, 3b; Anfragen und Fehlermeldungen:
 * docs/VORGABE-CONTROL-CENTER.md, Abschnitte 14 und 15.
 */

/** Chat: Text höchstens 4000 Zeichen, höchstens 10 Dateien je Nachricht */
export const CHAT_TEXT_MAX = 4000;
export const CHAT_ATTACHMENTS_MAX = 10;
/** so viele Nachrichten holt das Panel je Abruf */
export const CHAT_PAGE_SIZE = 50;
/** Abfragen: alle 5 s bei offenem Chat, sonst alle 60 s */
export const CHAT_POLL_MS = 5_000;
export const UNREAD_POLL_MS = 60_000;

/** Freigabe: Kommentar höchstens 2000 Zeichen (Pflicht bei „Änderungen“) */
export const COMMENT_MAX = 2000;

/** Anfragen „Dodaci“: 1–8 Einträge, Text höchstens 2000 Zeichen, höchstens 10 Dateien */
export const REQUEST_ITEMS_MAX = 8;
export const REQUEST_NOTE_MAX = 2000;
export const REQUEST_FILES_MAX = 10;

/** Fehlermeldungen „Prijava greške“: Titel 3–120, Beschreibung 10–4000, „wo“ bis 300, höchstens 10 Dateien */
export const ISSUE_TITLE_MIN = 3;
export const ISSUE_TITLE_MAX = 120;
export const ISSUE_TEXT_MIN = 10;
export const ISSUE_TEXT_MAX = 4000;
export const ISSUE_WHERE_MAX = 300;
export const ISSUE_FILES_MAX = 10;
/** „Još ne radi“: Kommentar 5–1000 Zeichen */
export const ISSUE_COMMENT_MIN = 5;
export const ISSUE_COMMENT_MAX = 1000;

/** Gespräch zum Ticket (Fassung 12): Kunden-Antwort 1–2000 Zeichen */
export const TICKET_MESSAGE_MIN = 1;
export const TICKET_MESSAGE_MAX = 2000;

/** Einschätzung des Kunden: blokira rad · smeta · sitnica */
export const ISSUE_SEVERITIES = ["blocking", "annoying", "minor"] as const;
export type IssueSeverityId = (typeof ISSUE_SEVERITIES)[number];

export function isIssueSeverity(value: unknown): value is IssueSeverityId {
  return typeof value === "string" && (ISSUE_SEVERITIES as readonly string[]).includes(value);
}

/** Dateien: 25 MB je Datei */
export const FILE_MAX_BYTES = 25 * 1024 * 1024;
export const FILE_NAME_MAX = 150;

/** Erlaubte Endungen und der Dateityp, den das Panel dafür an das Control Center meldet. */
export const FILE_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  zip: "application/zip",
} as const;

export type FileExtension = keyof typeof FILE_TYPES;

/** Für <input type="file" accept="…"> */
export const FILE_ACCEPT = Object.keys(FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

export const FILE_CATEGORIES = ["material", "design", "document", "other"] as const;
export type FileCategoryId = (typeof FILE_CATEGORIES)[number];

export function isFileCategory(value: unknown): value is FileCategoryId {
  return typeof value === "string" && (FILE_CATEGORIES as readonly string[]).includes(value);
}

/** Endung in Kleinbuchstaben, ohne Punkt; "" wenn es keine gibt. */
export function fileExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

export function mimeForName(name: string): string | null {
  const ext = fileExtension(name);
  return Object.hasOwn(FILE_TYPES, ext) ? FILE_TYPES[ext as FileExtension] : null;
}

export type FileProblem = "empty" | "tooLarge" | "type";

/** Prüfung vor dem Hochladen – im Browser (sofortige Meldung) und noch einmal im Route-Handler. */
export function checkFile(file: { name: string; size: number }): FileProblem | null {
  if (mimeForName(file.name) === null) return "type";
  if (!Number.isFinite(file.size) || file.size <= 0) return "empty";
  if (file.size > FILE_MAX_BYTES) return "tooLarge";
  return null;
}

/** Dateiname ohne Pfad und Steuerzeichen, höchstens 150 Zeichen (die Endung bleibt erhalten). */
export function cleanFileName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  if (base.length <= FILE_NAME_MAX) return base;
  const ext = fileExtension(base);
  const stem = ext ? base.slice(0, base.length - ext.length - 1) : base;
  const room = FILE_NAME_MAX - (ext ? ext.length + 1 : 0);
  return ext ? `${stem.slice(0, room)}.${ext}` : stem.slice(0, FILE_NAME_MAX);
}

/** Kennungen, die der Browser beisteuern darf – jede für genau ein Stück einer festen Adresse. */
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
/** Nummer einer Rechnung oder eines Angebots, z. B. „2026-0042“, „P-2026-0012“ */
export const DOCUMENT_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
/** Chat-Kennungen sind fortlaufende Zahlen als Text */
export const CHAT_ID_PATTERN = /^\d{1,20}$/;
/** Idempotency-Key: höchstens 100 Zeichen */
export const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

/** Kennung einer Anfrage aus „Dodaci“ */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isRequestId(value: unknown): value is string {
  return typeof value === "string" && REQUEST_ID_PATTERN.test(value);
}

/** Kennung einer Fehlermeldung aus „Prijava greške“ – dieselbe Form wie bei den Anfragen */
export const ISSUE_ID_PATTERN = REQUEST_ID_PATTERN;

export function isIssueId(value: unknown): value is string {
  return typeof value === "string" && ISSUE_ID_PATTERN.test(value);
}

/** Eine Zeile Text: Leerraum zusammengezogen, ohne Rand (Titel, „wo“). */
export function normalizeLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function isId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}

export function isDocumentNumber(value: unknown): value is string {
  return typeof value === "string" && DOCUMENT_NUMBER_PATTERN.test(value) && !value.includes("..");
}

export function isChatId(value: unknown): value is string {
  return typeof value === "string" && CHAT_ID_PATTERN.test(value);
}

/** Text einer Nachricht so, wie er gesendet wird: einheitliche Zeilenumbrüche, ohne Rand. */
export function normalizeChatText(text: string): string {
  return text.replace(/\r\n?/g, "\n").trim();
}

/** Ein frischer Schlüssel je Aktion (Nachricht, Datei). Derselbe Schlüssel wird bei jedem Wiederholen mitgeschickt. */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // randomUUID gibt es nur über https bzw. localhost – sonst aus Zufallsbytes bauen
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
