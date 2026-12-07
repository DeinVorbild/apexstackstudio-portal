import "server-only";
import fs from "node:fs";
import path from "node:path";
import { mockStatePath } from "../../env";
import type { ChatMessage, IssueSeverity, IssueStatus, Lang, PortalFile, PortalInvoice, RequestStatus, RequestWork } from "../types";
import type { MockCustomerKey } from "./sample";

/**
 * Veränderlicher Teil der Beispieldaten: Einladungen, Panel-Benutzer (mit dem Hash ihres
 * Kundenschlüssels), neue Chat-Nachrichten,
 * hochgeladene Dateien, angenommene Angebote (mit der danach bestätigten Rechnung), beantwortete
 * Freigaben, Anfragen („Dodaci“) samt den dazu angelegten Angeboten, Fehlermeldungen („Prijava
 * greške“). Liegt in einer EIGENEN
 * Datei (Vorgabe .data/mock.json, Dateien daneben in mock-files/) – strikt getrennt von der
 * Datenbank des Panels. Wird bei jedem Zugriff neu gelesen, damit `npm run mock:invite` und der
 * laufende Server dieselben Daten sehen.
 */

export interface MockInvitation {
  /** SHA-256 des Tokens – das Token selbst wird nicht gespeichert */
  tokenHash: string;
  customerKey: MockCustomerKey;
  email: string;
  name: string | null;
  createdAt: string;
  expiresAt: string;
  redeemedAt: string | null;
  revoked: boolean;
  /** Einlöse-Versuche mit falscher E-Mail; nach 5 ist das Token tot */
  failures: number;
}

export interface MockPortalUser {
  id: string;
  customerKey: MockCustomerKey;
  /** SHA-256 des ausgegebenen Kundenschlüssels – der Schlüssel selbst wird nicht gespeichert */
  keyHash: string;
  name: string;
  email: string;
  status: "active" | "blocked";
  language: Lang;
  emailNotifications: boolean;
  createdAt: string;
}

/** Anfrage, die ein Kunde im Panel angelegt hat (Stand, Angebot, Rechnung, Antwort stehen in `requestChanges`). */
export interface MockStoredRequest {
  id: string;
  projectId: string;
  items: Array<{ code: string; title: string }>;
  note: string | null;
  fileIds: string[];
  createdAt: string;
  createdBy: string;
}

/**
 * Was sich an einer Anfrage geändert hat – gilt für die festen Beispiele genauso wie für angelegte.
 * „accepted“ steht hier nur, wenn ApexStack die Anfrage ohne Angebot kostenlos angenommen hat
 * (`acceptMockRequestFree`); sonst ergibt es sich aus dem angenommenen Angebot.
 */
export interface MockRequestChange {
  status: RequestStatus;
  offerNumber?: string | null;
  reply?: string | null;
}

/** Angebot, das „Leo“ im Beispielmodus zu einer Anfrage angelegt hat (`npm run mock:offer`). */
export interface MockMadeOffer {
  number: string;
  /** JJJJ-MM-TT */
  date: string;
  validUntil: string | null;
  totalCents: number;
  currency: string;
  project: string | null;
  title: string | null;
  requestId: string;
  /** Geschenk („Poklon“): totalCents ist 0, es entsteht nie eine Rechnung */
  gift?: boolean;
  /** nur bei Geschenken: regulärer Wert zum Durchstreichen; null = ohne Wert */
  valueCents?: number | null;
  /** Text zum Angebot (was gemacht wird, Begründung des Preises) */
  description?: string | null;
}

/** Fehlermeldung, die ein Kunde im Panel angelegt hat (Stand und Antwort stehen in `issueChanges`). */
export interface MockStoredIssue {
  id: string;
  projectId: string;
  title: string;
  description: string;
  where: string | null;
  severity: IssueSeverity;
  fileIds: string[];
  createdAt: string;
  createdBy: string;
}

/** Was sich an einer Fehlermeldung geändert hat – gilt für die festen Beispiele genauso wie für angelegte. */
export interface MockIssueChange {
  status: IssueStatus;
  updatedAt: string;
  resolvedAt: string | null;
  reply: string | null;
  /** „Još ne radi“: Kommentare des Kunden beim erneuten Öffnen (sieht nur ApexStack) */
  reopened?: Array<{ at: string; by: string; comment: string }>;
}

/** Eine Nachricht im Gespräch zu einem Ticket (Fassung 12) – wie sie im Mock gespeichert wird. */
export interface MockTicketMessage {
  id: string;
  at: string;
  from: "customer" | "apexstack";
  authorName: string;
  text: string;
}

export interface MockState {
  version: 1;
  invitations: MockInvitation[];
  portalUsers: MockPortalUser[];
  /** je Kunde: neue Nachrichten und bis wohin der Kunde gelesen hat */
  chat: Record<
    string,
    {
      messages: ChatMessage[];
      customerReadUpTo: string | null;
      /** bis zu welcher Kunden-Nachricht ApexStack gelesen hat (ergänzt den festen Stand der Beispiele) */
      apexReadUpTo?: string | null;
    }
  >;
  /** nächste Chat-Kennung (eine Zählung für alle Kunden, wie im Control Center) */
  chatSeq: number;
  /** verschickte Passwort-Mails je Panel-Benutzer (Zeitpunkte) – für die Grenze 3 je Stunde */
  resetMails: Record<string, string[]>;
  /** je Kunde: hochgeladene Dateien (Inhalt liegt in mock-files/<id>) */
  files: Record<string, PortalFile[]>;
  /**
   * je „Kunde:Angebotsnummer“: die Annahme. `invoice` = die Rechnung dazu – sie entsteht erst, wenn
   * ApexStack sie bestätigt (`npm run mock:offer -- <anfrage> --invoice`), und hängt am Eintrag der
   * Annahme, damit beides immer zusammenpasst.
   */
  offers: Record<string, { acceptedAt: string; acceptedBy: string; invoice?: PortalInvoice | null }>;
  approvals: Record<
    string,
    { status: "approved" | "changes_requested"; respondedAt: string; respondedBy: string; comment: string | null }
  >;
  /**
   * Schon ausgeführte POST-Aufrufe je „Panel-Benutzer:Idempotency-Key“ (24 h): Derselbe Schlüssel
   * liefert dieselbe Antwort ohne neue Wirkung – wie im Control Center.
   */
  idempotency?: Record<string, { path: string; at: string; result: unknown }>;
  /** je Kunde: Anfragen aus „Dodaci“, die im Panel angelegt wurden */
  requests: Record<string, MockStoredRequest[]>;
  /** je „Kunde:Anfrage“: Stand, Angebot, Rechnung, Antwort (Beispiele und angelegte Anfragen) */
  requestChanges: Record<string, MockRequestChange>;
  /** je Kunde: Angebote, die zu einer Anfrage angelegt wurden */
  madeOffers: Record<string, MockMadeOffer[]>;
  /** je „Kunde:Anfrage“: Arbeitsstand, den „Leo“ gesetzt hat (`npm run mock:offer -- <anfrage> --work …`) */
  requestWork: Record<string, RequestWork>;
  /** je Kunde: Fehlermeldungen aus „Prijava greške“, die im Panel angelegt wurden */
  issues: Record<string, MockStoredIssue[]>;
  /** je „Kunde:Meldung“: Stand, Zeitpunkte, Antwort (Beispiele und angelegte Meldungen) */
  issueChanges: Record<string, MockIssueChange>;
  /** je „Kunde:Anfrage“: Gespräch (Kunde ↔ ApexStack), älteste zuerst – ergänzt die festen Beispiele */
  requestMessages: Record<string, MockTicketMessage[]>;
  /** je „Kunde:Meldung“: Gespräch (Kunde ↔ ApexStack), älteste zuerst – ergänzt die festen Beispiele */
  issueMessages: Record<string, MockTicketMessage[]>;
  /**
   * nächste laufende Nummer für im Panel geschriebene Ticket-Nachrichten (eine Zählung für alle Kunden).
   * Startet weit über den festen Beispiel-Nachrichten (siehe sample.ts, < 100000), damit eine neue
   * Antwort nie dieselbe Kennung wie eine Beispielnachricht bekommt.
   */
  messageSeq: number;
  /** nächste laufende Nummer für Anfragen, Angebote, Rechnungen und Fehlermeldungen aus dem Beispielmodus */
  docSeq: number;
}

function empty(): MockState {
  return {
    version: 1,
    invitations: [],
    portalUsers: [],
    chat: {},
    chatSeq: 5000,
    resetMails: {},
    files: {},
    offers: {},
    approvals: {},
    requests: {},
    requestChanges: {},
    madeOffers: {},
    requestWork: {},
    issues: {},
    issueChanges: {},
    requestMessages: {},
    issueMessages: {},
    messageSeq: 100000,
    docSeq: 9001,
  };
}

export function loadMockState(): MockState {
  const file = mockStatePath();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<MockState>;
    if (parsed && parsed.version === 1) return { ...empty(), ...parsed };
  } catch {
    /* Datei fehlt oder ist kaputt → leerer Anfangsstand */
  }
  return empty();
}

/**
 * Stand der Beispieldaten als kurzer Text (Änderungszeit und Größe der Datei). Der Zwischenspeicher
 * der Datenschicht vergleicht ihn: Hat ein Skript die Datei geändert, zeigt der laufende Server
 * das beim nächsten Aufruf – ohne Wartezeit.
 */
export function mockRevision(): string {
  try {
    const stat = fs.statSync(mockStatePath());
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return "";
  }
}

function save(state: MockState): void {
  const file = mockStatePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

/** Lesen – ändern – schreiben in einem Schritt. */
export function mutateMockState<T>(change: (state: MockState) => T): T {
  const state = loadMockState();
  const result = change(state);
  save(state);
  return result;
}

function filesDir(): string {
  return path.join(path.dirname(mockStatePath()), "mock-files");
}

const FILE_ID = /^[0-9a-f-]{36}$/;

export function writeMockFile(id: string, data: Uint8Array): void {
  if (!FILE_ID.test(id)) throw new Error("ungültige Dateikennung");
  fs.mkdirSync(filesDir(), { recursive: true });
  fs.writeFileSync(path.join(filesDir(), id), data);
}

export function readMockFile(id: string): Uint8Array | null {
  if (!FILE_ID.test(id)) return null;
  try {
    return new Uint8Array(fs.readFileSync(path.join(filesDir(), id)));
  } catch {
    return null;
  }
}

/** Beispieldaten auf den Anfangsstand zurücksetzen (Skript `npm run mock:reset`, Tests). */
export function resetMockState(): void {
  fs.rmSync(mockStatePath(), { force: true });
  fs.rmSync(filesDir(), { recursive: true, force: true });
}
