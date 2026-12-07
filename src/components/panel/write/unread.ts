/**
 * Zahl der ungelesenen Nachrichten für die Marke in der Navigation – ein gemeinsamer Stand für
 * die seitliche Navigation, die untere Leiste und das Blatt „Više“.
 *
 * - Gefragt wird etwa alle 60 s, und nur, solange das Fenster sichtbar ist.
 * - Ist der Chat offen, fragt er selbst alle 5 s und meldet die Zahl hierher; die eigene Abfrage
 *   ruht dann (keine doppelten Aufrufe an das Control Center).
 * - Bei 429 wird so lange gewartet, wie die Antwort verlangt.
 */
import { apiCall } from "./client-api";
import { UNREAD_POLL_MS } from "./rules";

type Listener = () => void;

const listeners = new Set<Listener>();
let unread = 0;
let lastId: string | null = null;
let chatOpen = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let lastPollAt = 0;
let stopped = false;
/** laufender Abruf – wird beim Verlassen der Seite selbst beendet (sonst meldet Safari den Abbruch als Fehler) */
let inFlight: AbortController | null = null;
/** bis dahin wird nichts Neues gefragt: Die Seite wird gerade verlassen */
let leavingUntil = 0;

function emit(): void {
  for (const listener of listeners) listener();
}

export function getUnread(): number {
  return unread;
}

export function getServerUnread(): number {
  return 0;
}

/** Vom offenen Chat: aktueller Stand (und die neueste bekannte Nachricht als Zeiger). */
export function publishUnread(count: number, newestId?: string | null): void {
  const next = Math.max(0, Math.trunc(count));
  if (newestId) lastId = newestId;
  if (next !== unread) {
    unread = next;
    emit();
  }
}

function schedule(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (listeners.size === 0 || stopped) return;
  timer = setTimeout(() => void poll(), ms);
}

async function poll(): Promise<void> {
  if (running || listeners.size === 0 || stopped) return;
  if (document.visibilityState !== "visible" || chatOpen > 0) {
    // ruht: Sichtbarkeit bzw. das Schließen des Chats stoßen die nächste Abfrage an
    return;
  }
  if (Date.now() < leavingUntil) {
    schedule(leavingUntil - Date.now() + 50);
    return;
  }
  running = true;
  lastPollAt = Date.now();
  const controller = new AbortController();
  inFlight = controller;
  const result = await apiCall<{ unread: number; lastId: string | null }>(
    lastId ? `/api/chat/unread?after=${encodeURIComponent(lastId)}` : "/api/chat/unread",
    { signal: controller.signal },
  );
  inFlight = null;
  running = false;
  if (controller.signal.aborted) {
    // Die Seite wird verlassen. Bleibt sie doch (Verlassen abgebrochen), wird später wieder gefragt.
    lastPollAt = 0;
    schedule(UNREAD_POLL_MS);
    return;
  }
  if (result.ok) {
    publishUnread(result.data.unread, result.data.lastId);
    schedule(UNREAD_POLL_MS);
  } else if (result.problem === "unauthorized" || result.problem === "notFound" || result.problem === "forbidden") {
    // Sitzung beendet oder kein Chat für diesen Kunden: nicht weiter fragen
    stopped = true;
  } else {
    schedule(result.retryAfterMs ?? UNREAD_POLL_MS);
  }
}

function onLeave(): void {
  leavingUntil = Date.now() + 4_000;
  inFlight?.abort();
}

function onReturn(event: PageTransitionEvent): void {
  if (event.persisted) onVisibility();
}

function onVisibility(): void {
  if (document.visibilityState !== "visible") return;
  const due = lastPollAt + UNREAD_POLL_MS - Date.now();
  if (due <= 0) void poll();
  else schedule(due);
}

export function subscribeUnread(listener: Listener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    stopped = false;
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onLeave);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("pageshow", onReturn);
    void poll();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("pageshow", onReturn);
      if (timer) clearTimeout(timer);
      timer = null;
    }
  };
}

/** Der Chat meldet sich an und ab. Solange er offen ist, ruht die eigene Abfrage. */
export function setChatOpen(open: boolean): void {
  chatOpen = Math.max(0, chatOpen + (open ? 1 : -1));
  if (chatOpen === 0 && listeners.size > 0) schedule(UNREAD_POLL_MS);
  else if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}
