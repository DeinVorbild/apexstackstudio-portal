/**
 * Der Chat als reine Rechnung – ohne Browser, ohne Netz, damit er sich vollständig testen lässt:
 * Reihenfolge, Zusammenführen (Nachladen, Abholen, eigene Antworten), optimistische Nachrichten,
 * Gelesen-Stand, Tagestrenner, Links im Text.
 *
 * Kennungen der Nachrichten sind fortlaufende Zahlen als Text. Sie werden nie als Zahl gerechnet
 * (sie können größer werden, als JavaScript genau darstellen kann), sondern als Text verglichen.
 */
import { PANEL_TIME_ZONE } from "@/lib/format";

export interface ChatAttachment {
  fileId: string;
  name: string;
  sizeBytes: number;
  mime: string;
}

export interface ChatItem {
  id: string;
  /** ISO 8601 in UTC */
  at: string;
  from: "customer" | "apexstack";
  authorName: string;
  text: string;
  attachments: ChatAttachment[];
}

export type SendProblem = "network" | "rateLimited" | "invalid" | "unavailable";

/** Eine eigene Nachricht, die schon zu sehen, aber noch nicht bestätigt ist. */
export interface PendingItem {
  /** Idempotency-Key dieser Nachricht – bleibt bei jedem Wiederholen derselbe */
  key: string;
  createdAt: number;
  text: string;
  attachments: ChatAttachment[];
  status: "sending" | "failed";
  problem?: SendProblem;
}

// ---- Reihenfolge ------------------------------------------------------------------------------

function digits(id: string): string {
  const trimmed = id.replace(/^0+(?=\d)/, "");
  return trimmed;
}

/** Vergleich zweier Kennungen: negativ = a ist älter. */
export function compareIds(a: string, b: string): number {
  const x = digits(a);
  const y = digits(b);
  if (x.length !== y.length) return x.length - y.length;
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Führt Nachrichten zusammen: jede Kennung genau einmal, älteste zuerst. Gleich, ob die neuen
 * von „ältere laden“ (neueste zuerst), vom Abholen (älteste zuerst) oder aus der Antwort auf das
 * eigene Senden stammen.
 */
export function mergeMessages(current: readonly ChatItem[], incoming: readonly ChatItem[]): ChatItem[] {
  const byId = new Map<string, ChatItem>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => compareIds(a.id, b.id));
}

export function newestId(messages: readonly ChatItem[]): string | null {
  return messages[messages.length - 1]?.id ?? null;
}

export function oldestId(messages: readonly ChatItem[]): string | null {
  return messages[0]?.id ?? null;
}

// ---- Gelesen ----------------------------------------------------------------------------------

/** Hat ApexStack diese eigene Nachricht gelesen? (`readUpTo` = höchste gelesene Kunden-Nachricht) */
export function isReadByApexStack(message: ChatItem, readUpTo: string | null): boolean {
  return message.from === "customer" && readUpTo !== null && compareIds(message.id, readUpTo) <= 0;
}

/** Die jüngsten `unread` Nachrichten von ApexStack – das sind die noch ungelesenen. Älteste zuerst. */
export function unreadMessageIds(messages: readonly ChatItem[], unread: number): string[] {
  if (!(unread > 0)) return [];
  const fromApex = messages.filter((m) => m.from === "apexstack").map((m) => m.id);
  return fromApex.slice(-Math.min(unread, fromApex.length));
}

/** Wie viele davon bleiben ungelesen, wenn bis einschließlich `upTo` gelesen ist? */
export function unreadAfter(unreadIds: readonly string[], upTo: string | null): number {
  if (upTo === null) return unreadIds.length;
  return unreadIds.filter((id) => compareIds(id, upTo) > 0).length;
}

// ---- Optimistische Nachrichten ----------------------------------------------------------------

function sameFiles(a: readonly ChatAttachment[], b: readonly ChatAttachment[]): boolean {
  if (a.length !== b.length) return false;
  const ids = new Set(a.map((f) => f.fileId));
  return b.every((f) => ids.has(f.fileId));
}

/**
 * Nimmt wartende Nachrichten heraus, die inzwischen angekommen sind – etwa wenn das Abholen die
 * eigene Nachricht liefert, bevor (oder obwohl nicht) die Antwort auf das Senden eintrifft.
 * Erkannt wird sie an Verfasser, Text und Anhängen; je angekommener Nachricht höchstens eine.
 */
export function settlePending(
  pending: readonly PendingItem[],
  arrived: readonly ChatItem[],
  authorName: string,
): PendingItem[] {
  const rest = [...pending];
  for (const message of arrived) {
    if (message.from !== "customer" || message.authorName !== authorName) continue;
    const sentAt = Date.parse(message.at);
    const index = rest.findIndex(
      (p) =>
        p.text === message.text &&
        sameFiles(p.attachments, message.attachments) &&
        // nicht mit einer gleichlautenden älteren Nachricht verwechseln
        (Number.isNaN(sentAt) || sentAt >= p.createdAt - 120_000),
    );
    if (index >= 0) rest.splice(index, 1);
  }
  return rest;
}

// ---- Zeit (immer Europe/Podgorica, in jedem Browser gleich) -----------------------------------

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

let formatter: Intl.DateTimeFormat | null = null;

/**
 * Bestandteile eines Zeitpunkts in der Zeit von Montenegro. Bewusst nur Zahlen: So liefern Server
 * und jeder Browser dasselbe (ausgeschriebene Daten unterscheiden sich je nach Browser-Version).
 */
export function zonedParts(timestamp: string | number): ZonedParts | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  formatter ??= new Intl.DateTimeFormat("en-CA", {
    timeZone: PANEL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const { year, month, day, hour, minute } = parts;
  if (year === undefined || month === undefined || day === undefined || hour === undefined || minute === undefined) {
    return null;
  }
  return { year, month, day, hour: hour % 24, minute };
}

function two(n: number): string {
  return String(n).padStart(2, "0");
}

/** „JJJJ-MM-TT“ in Montenegro-Zeit */
export function dayKey(timestamp: string | number): string {
  const p = zonedParts(timestamp);
  return p ? `${p.year}-${two(p.month)}-${two(p.day)}` : "";
}

/** „09:12“ in Montenegro-Zeit */
export function clockTime(timestamp: string | number): string {
  const p = zonedParts(timestamp);
  return p ? `${two(p.hour)}:${two(p.minute)}` : "";
}

function shiftDay(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) return "";
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export type DayLabel =
  | { kind: "today" }
  | { kind: "yesterday" }
  | { kind: "date"; day: number; month: number; year: number; sameYear: boolean };

/** Beschriftung eines Tagestrenners, bezogen auf „jetzt“. */
export function describeDay(key: string, now: number): DayLabel {
  const today = dayKey(now);
  if (key === today) return { kind: "today" };
  if (key === shiftDay(today, -1)) return { kind: "yesterday" };
  const [year = 0, month = 0, day = 0] = key.split("-").map(Number);
  return { kind: "date", day, month, year, sameYear: key.slice(0, 4) === today.slice(0, 4) };
}

// ---- Ansicht: Tagestrenner, Gruppen, „neu“-Marke ----------------------------------------------

export type TimelineRow =
  | { kind: "day"; key: string; day: string }
  | { kind: "unread"; key: string }
  | {
      kind: "message";
      key: string;
      message: ChatItem;
      /** erste bzw. letzte Nachricht einer Folge desselben Verfassers */
      first: boolean;
      last: boolean;
    }
  | { kind: "pending"; key: string; pending: PendingItem; first: boolean; last: boolean };

/**
 * Baut die Liste, wie sie erscheint: älteste oben, neueste unten, davor je Tag ein Trenner, vor
 * der ersten ungelesenen Nachricht eine Marke, wartende eigene Nachrichten ganz unten.
 */
export function buildTimeline(
  messages: readonly ChatItem[],
  pending: readonly PendingItem[],
  options: { firstUnreadId?: string | null } = {},
): TimelineRow[] {
  type Entry =
    | { kind: "message"; day: string; author: string; message: ChatItem }
    | { kind: "pending"; day: string; author: string; pending: PendingItem };
  const entries: Entry[] = [
    ...messages.map(
      (message): Entry => ({
        kind: "message",
        day: dayKey(message.at),
        author: `${message.from}:${message.authorName}`,
        message,
      }),
    ),
    ...pending.map(
      (item): Entry => ({ kind: "pending", day: dayKey(item.createdAt), author: "customer:", pending: item }),
    ),
  ];

  const rows: TimelineRow[] = [];
  let previous: Entry | null = null;
  entries.forEach((entry, index) => {
    const next = entries[index + 1] ?? null;
    const newDay = !previous || previous.day !== entry.day;
    if (newDay) rows.push({ kind: "day", key: `day-${entry.day}-${index}`, day: entry.day });
    const marksUnread = entry.kind === "message" && entry.message.id === options.firstUnreadId;
    if (marksUnread) rows.push({ kind: "unread", key: "unread" });

    // eigene wartende Nachrichten schließen an die eigenen bestätigten an
    const side = (e: Entry) => (e.kind === "pending" ? "customer" : e.message.from);
    const sameAsPrevious =
      !newDay && !marksUnread && previous !== null && side(previous) === side(entry) && sameAuthor(previous, entry);
    const sameAsNext =
      next !== null &&
      next.day === entry.day &&
      side(next) === side(entry) &&
      sameAuthor(entry, next) &&
      !(next.kind === "message" && next.message.id === options.firstUnreadId);

    if (entry.kind === "message") {
      rows.push({ kind: "message", key: `m-${entry.message.id}`, message: entry.message, first: !sameAsPrevious, last: !sameAsNext });
    } else {
      rows.push({ kind: "pending", key: `p-${entry.pending.key}`, pending: entry.pending, first: !sameAsPrevious, last: !sameAsNext });
    }
    previous = entry;
  });
  return rows;
}

function sameAuthor(
  a: { kind: string; author: string },
  b: { kind: string; author: string },
): boolean {
  // wartende Nachrichten sind immer die eigenen – der Name spielt dort keine Rolle
  if (a.kind === "pending" || b.kind === "pending") return true;
  return a.author === b.author;
}

// ---- Links im Text ----------------------------------------------------------------------------

export type TextPart = { kind: "text"; value: string } | { kind: "link"; value: string; href: string };

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING = /[.,;:!?…»”“’)\]}]+$/;

/**
 * Zerlegt reinen Text in Text und Links. Ein Link entsteht nur aus einer vollständigen Adresse mit
 * http oder https – alles andere (javascript:, data:, Adressen ohne Schema) bleibt Text. Der Text
 * selbst wird nie als HTML ausgegeben; das Ergebnis sind Stücke für React.
 */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    let raw = match[0];
    // Satzzeichen am Ende gehören zum Satz, nicht zur Adresse – außer eine Klammer wurde in ihr geöffnet
    for (;;) {
      const tail = TRAILING.exec(raw)?.[0];
      if (!tail) break;
      const last = raw[raw.length - 1];
      if (last === ")" && (raw.match(/\(/g)?.length ?? 0) >= (raw.match(/\)/g)?.length ?? 0)) break;
      raw = raw.slice(0, -1);
    }
    let href: string | null = null;
    if (raw.length <= 2000) {
      try {
        const url = new URL(raw);
        if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname && !url.username && !url.password) {
          href = url.href;
        }
      } catch {
        href = null;
      }
    }
    if (!href) continue;
    if (start > cursor) parts.push({ kind: "text", value: text.slice(cursor, start) });
    parts.push({ kind: "link", value: raw, href });
    cursor = start + raw.length;
  }
  if (cursor < text.length) parts.push({ kind: "text", value: text.slice(cursor) });
  return parts;
}
