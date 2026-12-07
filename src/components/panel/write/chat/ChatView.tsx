"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, LoaderCircle, MessageCircle, Upload, WifiOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { apiCall, goToLogin } from "../client-api";
import {
  buildTimeline,
  clockTime,
  compareIds,
  describeDay,
  mergeMessages,
  newestId,
  oldestId,
  settlePending,
  unreadAfter,
  unreadMessageIds,
  type ChatAttachment,
  type ChatItem,
  type PendingItem,
  type SendProblem,
} from "../chat-model";
import { decimalMark } from "../format";
import { CHAT_POLL_MS, newIdempotencyKey } from "../rules";
import { publishUnread, setChatOpen } from "../unread";
import { Composer, type ComposerHandle } from "./Composer";
import { MessageRow, PendingRow } from "./MessageRow";

interface Updates {
  items: ChatItem[];
  unread: number;
  readUpTo: string | null;
}

const MONTH_KEYS = [
  "months.m1",
  "months.m2",
  "months.m3",
  "months.m4",
  "months.m5",
  "months.m6",
  "months.m7",
  "months.m8",
  "months.m9",
  "months.m10",
  "months.m11",
  "months.m12",
] as const;

/** So nah am unteren Rand gilt die Liste als „ganz unten“ (dann rücken neue Nachrichten nach). */
const NEAR_BOTTOM = 96;

function sendProblem(problem: string): SendProblem {
  if (problem === "network") return "network";
  if (problem === "rateLimited") return "rateLimited";
  if (problem === "invalid" || problem === "conflict") return "invalid";
  return "unavailable";
}

/**
 * Der Chat: ein Gespräch je Kunde. Verlauf (neueste unten), ältere nachladen, alle 5 s Neues
 * abholen (ruht, solange das Fenster nicht sichtbar ist), senden mit sofortiger Anzeige und
 * sauberem Zurücknehmen bei Fehler, Anhänge, Gelesen-Anzeige, „gelesen“ melden, sobald eine
 * Nachricht von ApexStack zu sehen ist.
 */
export function ChatView({
  eyebrow,
  initialMessages,
  initialHasMore,
  initialUnread,
  initialReadUpTo,
  userName,
  now: serverNow,
  canAttach,
}: {
  eyebrow: string;
  /** älteste zuerst */
  initialMessages: ChatItem[];
  initialHasMore: boolean;
  initialUnread: number;
  initialReadUpTo: string | null;
  userName: string;
  /** Zeit des Servers beim Rendern – damit „Danas“ auf Server und Browser gleich ausfällt */
  now: number;
  canAttach: boolean;
}) {
  const t = useTranslations("chat");
  const common = useTranslations("writeCommon");
  const mark = decimalMark(useLocale());

  const [messages, setMessages] = useState<ChatItem[]>(initialMessages);
  const messagesRef = useRef(initialMessages);
  const [pending, setPending] = useState<PendingItem[]>([]);
  const pendingRef = useRef<PendingItem[]>([]);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [readUpTo, setReadUpTo] = useState<string | null>(initialReadUpTo);
  const [unread, setUnread] = useState(Math.max(0, initialUnread));
  const [markerId, setMarkerId] = useState<string | null>(
    () => unreadMessageIds(initialMessages, initialUnread)[0] ?? null,
  );
  const [connectionLost, setConnectionLost] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [now, setNow] = useState(serverNow);
  const [dragging, setDragging] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const stick = useRef(true);
  /** eine Nachricht im Sichtfenster und ihr Abstand zum oberen Rand der Liste – damit Gelesenes stehen bleibt */
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const anchorFrame = useRef(0);
  const markedUpTo = useRef<string | null>(null);
  const marking = useRef(false);
  const delivering = useRef(new Set<string>());
  const dragDepth = useRef(0);

  const commitMessages = useCallback((next: ChatItem[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const commitPending = useCallback((next: PendingItem[]) => {
    pendingRef.current = next;
    setPending(next);
  }, []);

  // ---- Zeit für die Tagestrenner ---------------------------------------------------------------
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const dayText = useCallback(
    (key: string) => {
      const label = describeDay(key, now);
      if (label.kind === "today") return common("today");
      if (label.kind === "yesterday") return common("yesterday");
      const month = common(MONTH_KEYS[label.month - 1] ?? "months.m1");
      return label.sameYear
        ? common("dateShort", { day: String(label.day), month })
        : common("dateLong", { day: String(label.day), month, year: String(label.year) });
    },
    [common, now],
  );

  // ---- Neues übernehmen ------------------------------------------------------------------------
  const applyUpdates = useCallback(
    (updates: Updates) => {
      const known = new Set(messagesRef.current.map((m) => m.id));
      const fresh = updates.items.filter((m) => !known.has(m.id));
      const merged = fresh.length ? mergeMessages(messagesRef.current, fresh) : messagesRef.current;

      if (fresh.length) {
        const list = listRef.current;
        const atBottom = !list || Math.abs(list.scrollTop) < NEAR_BOTTOM;
        const incoming = fresh.filter((m) => m.from === "apexstack");
        if (incoming.length) {
          if (!atBottom || document.visibilityState !== "visible") {
            if (!atBottom) setShowJump(true);
            // Marke „neu“ vor die erste Nachricht, die gerade niemand sieht. Eine vorhandene Marke bleibt,
            // wo sie ist – beim Lesen weiter oben verschwindet keine Zeile aus dem Blickfeld.
            setMarkerId((current) => current ?? incoming[0]?.id ?? null);
          } else {
            // Die Liste ist unten und sichtbar: Die neue Nachricht wird gleich gelesen, eine alte Marke hat ausgedient.
            setMarkerId(null);
          }
        }
        const latest = incoming[incoming.length - 1];
        // mit Uhrzeit, damit zwei Nachrichten desselben Verfassers nacheinander beide vorgelesen werden
        if (latest) setAnnouncement(`${t("announceNew", { name: latest.authorName })} · ${clockTime(latest.at)}`);
        commitMessages(merged);
        const settled = settlePending(pendingRef.current, fresh, userName);
        if (settled.length !== pendingRef.current.length) commitPending(settled);
      }

      setReadUpTo((current) =>
        updates.readUpTo !== null && (current === null || compareIds(updates.readUpTo, current) > 0)
          ? updates.readUpTo
          : current,
      );
      // Was hier schon als gelesen gemeldet ist, zählt nicht mehr – auch wenn die Antwort älter ist als die Meldung.
      // (Die Zahl des Servers kann größer sein als das, was geladen ist: Dann zählt nur der Abzug.)
      const serverUnread = Math.max(0, Math.trunc(updates.unread));
      const ids = unreadMessageIds(merged, serverUnread);
      const effective = Math.max(0, serverUnread - (ids.length - unreadAfter(ids, markedUpTo.current)));
      setUnread(effective);
      publishUnread(effective, newestId(merged));
    },
    [commitMessages, commitPending, t, userName],
  );

  // ---- Abholen: alle 5 s, nur bei sichtbarem Fenster -------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let failures = 0;
    // Ein laufender Abruf wird beim Verlassen der Seite selbst beendet – sonst bricht ihn der Browser
    // ab und meldet das (Safari) als Fehler in der Konsole.
    let inFlight: AbortController | null = null;
    /** bis dahin wird nichts Neues abgeholt: Die Seite wird gerade verlassen */
    let leavingUntil = 0;

    const schedule = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = cancelled ? null : setTimeout(() => void run(), ms);
    };

    const run = async () => {
      if (cancelled || running) return;
      if (document.visibilityState !== "visible") return; // ruht – „sichtbar“ stößt wieder an
      if (Date.now() < leavingUntil) {
        schedule(leavingUntil - Date.now() + 50);
        return;
      }
      running = true;
      const after = newestId(messagesRef.current);
      const controller = new AbortController();
      inFlight = controller;
      const result = await apiCall<Updates>(
        after ? `/api/chat/updates?after=${encodeURIComponent(after)}` : "/api/chat/updates",
        { signal: controller.signal },
      );
      inFlight = null;
      running = false;
      if (cancelled) return;
      if (controller.signal.aborted) {
        // Die Seite wird verlassen. Bleibt sie doch (Verlassen abgebrochen), geht es im alten Takt weiter.
        schedule(CHAT_POLL_MS);
        return;
      }
      if (result.ok) {
        failures = 0;
        setConnectionLost(false);
        applyUpdates(result.data);
        // 100 = volle Lieferung: es kann noch mehr geben – gleich weiterholen
        schedule(result.data.items.length >= 100 ? 0 : CHAT_POLL_MS);
      } else if (result.problem === "unauthorized") {
        goToLogin();
      } else {
        failures += 1;
        if (failures >= 2) setConnectionLost(true);
        // bei 429 so lange warten, wie verlangt; sonst langsam seltener fragen (höchstens alle 30 s)
        schedule(result.retryAfterMs ?? Math.min(30_000, CHAT_POLL_MS * 2 ** Math.min(failures - 1, 3)));
      }
    };

    const wake = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        void run();
      } else if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const leave = () => {
      // Kein neuer Abruf, während die nächste Seite lädt. Bleibt die Seite doch, geht es danach weiter.
      leavingUntil = Date.now() + 4_000;
      inFlight?.abort();
    };
    // zurück aus dem Seitenspeicher des Browsers (Zurück-Taste): gleich wieder abholen
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) wake();
    };

    setChatOpen(true);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    // „beforeunload“ kommt, bevor der Browser laufende Abrufe selbst abbricht; „pagehide“ deckt den Rest ab
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    schedule(CHAT_POLL_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      inFlight?.abort();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      setChatOpen(false);
    };
  }, [applyUpdates]);

  // Zahl für die Marke in der Navigation gleich beim Öffnen setzen
  useEffect(() => {
    publishUnread(Math.max(0, initialUnread), newestId(initialMessages));
  }, [initialMessages, initialUnread]);

  // ---- Senden ----------------------------------------------------------------------------------
  const deliver = useCallback(
    async (item: PendingItem) => {
      // dieselbe Nachricht nie zweimal gleichzeitig unterwegs
      if (delivering.current.has(item.key)) return;
      delivering.current.add(item.key);
      const result = await apiCall<ChatItem>("/api/chat/messages", {
        json: { text: item.text, fileIds: item.attachments.map((a) => a.fileId) },
        // ein Schlüssel je Nachricht – beim Wiederholen derselbe: das Control Center legt sie nie doppelt an
        idempotencyKey: item.key,
      });
      delivering.current.delete(item.key);
      if (result.ok) {
        commitMessages(mergeMessages(messagesRef.current, [result.data]));
        commitPending(pendingRef.current.filter((p) => p.key !== item.key));
        return;
      }
      if (result.problem === "unauthorized") {
        goToLogin();
        return;
      }
      const problem = sendProblem(result.problem);
      commitPending(
        pendingRef.current.map((p) => (p.key === item.key ? { ...p, status: "failed" as const, problem } : p)),
      );
      setAnnouncement(`${t("status.failed")}: ${t(`failed.${problem}`)}`);
    },
    [commitMessages, commitPending, t],
  );

  const send = useCallback(
    (text: string, attachments: ChatAttachment[]) => {
      const item: PendingItem = {
        key: newIdempotencyKey(),
        createdAt: Date.now(),
        text,
        attachments,
        status: "sending",
      };
      stick.current = true;
      setShowJump(false);
      setMarkerId(null);
      commitPending([...pendingRef.current, item]);
      void deliver(item);
    },
    [commitPending, deliver],
  );

  const retry = useCallback(
    (key: string) => {
      const item = pendingRef.current.find((p) => p.key === key);
      if (!item || item.status !== "failed") return;
      const again: PendingItem = { ...item, status: "sending", problem: undefined };
      commitPending(pendingRef.current.map((p) => (p.key === key ? again : p)));
      void deliver(again);
    },
    [commitPending, deliver],
  );

  const discard = useCallback(
    (key: string) => {
      const item = pendingRef.current.find((p) => p.key === key);
      if (!item) return;
      commitPending(pendingRef.current.filter((p) => p.key !== key));
      // Zurücknehmen heißt: Der Text (samt Anhängen) liegt wieder im Eingabefeld – nichts geht verloren.
      if (composerRef.current?.isEmpty()) composerRef.current.restore(item.text, item.attachments);
      else composerRef.current?.focus();
    },
    [commitPending],
  );

  // ---- Ältere nachladen ------------------------------------------------------------------------
  const loadOlder = useCallback(async () => {
    if (loadingOlder) return;
    setLoadingOlder(true);
    setOlderFailed(false);
    const before = oldestId(messagesRef.current);
    const result = await apiCall<{ items: ChatItem[]; hasMore: boolean }>(
      before ? `/api/chat/messages?before=${encodeURIComponent(before)}` : "/api/chat/messages",
    );
    setLoadingOlder(false);
    if (result.ok) {
      commitMessages(mergeMessages(messagesRef.current, result.data.items));
      setHasMore(result.data.hasMore);
      if (!result.data.hasMore) listRef.current?.focus();
    } else if (result.problem === "unauthorized") {
      goToLogin();
    } else {
      setOlderFailed(true);
    }
  }, [commitMessages, loadingOlder]);

  // ---- Liste: unten bleiben, Position halten ---------------------------------------------------
  // Die Liste ist „umgekehrt“ gestapelt (flex-col-reverse): Ihr Ursprung ist der untere Rand. Sie
  // beginnt deshalb unten und bleibt unten, wenn dort etwas dazukommt. Liest man weiter oben, bleibt
  // das Gelesene stehen: Vor jeder Änderung ist eine Nachricht im Sichtfenster als Anker gemerkt;
  // nach der Änderung wird so weit geblättert, dass sie wieder an derselben Stelle steht – gleich,
  // ob oben ältere Nachrichten, unten neue oder die Marke „neu“ dazugekommen sind.
  const recordAnchor = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const box = list.getBoundingClientRect();
    for (const element of list.querySelectorAll<HTMLElement>("[data-message-id]")) {
      const rect = element.getBoundingClientRect();
      if (rect.bottom > box.top + 1) {
        anchor.current = { id: element.dataset.messageId ?? "", top: rect.top - box.top };
        return;
      }
    }
    anchor.current = null;
  }, []);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (stick.current) {
      list.scrollTop = 0;
    } else if (anchor.current) {
      const element = list.querySelector<HTMLElement>(`[data-message-id="${anchor.current.id}"]`);
      if (element) {
        const moved = element.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.current.top;
        if (Math.abs(moved) > 0.5) list.scrollTop += moved;
      }
    }
    recordAnchor();
  }, [messages, pending, markerId, hasMore, loadingOlder, olderFailed, recordAnchor]);

  const onScroll = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const atBottom = Math.abs(list.scrollTop) < NEAR_BOTTOM;
    stick.current = atBottom;
    if (atBottom) setShowJump(false);
    if (!anchorFrame.current) {
      anchorFrame.current = requestAnimationFrame(() => {
        anchorFrame.current = 0;
        recordAnchor();
      });
    }
  }, [recordAnchor]);

  useEffect(() => () => cancelAnimationFrame(anchorFrame.current), []);

  const jumpToBottom = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
    stick.current = true;
    setShowJump(false);
  }, []);

  // ---- „Gelesen“ melden, sobald eine ungelesene Nachricht zu sehen ist ---------------------------
  const unreadIds = useMemo(() => unreadMessageIds(messages, unread), [messages, unread]);
  const unreadKey = unreadIds.join(",");
  const unreadIdsRef = useRef<string[]>(unreadIds);
  unreadIdsRef.current = unreadIds;

  const markRead = useCallback(async (upTo: string) => {
    if (marking.current) return;
    if (markedUpTo.current !== null && compareIds(upTo, markedUpTo.current) <= 0) return;
    marking.current = true;
    const result = await apiCall<null>("/api/chat/read", { json: { upTo } });
    marking.current = false;
    if (result.ok) {
      markedUpTo.current = upTo;
      const rest = unreadAfter(unreadIdsRef.current, upTo);
      setUnread(rest);
      publishUnread(rest, newestId(messagesRef.current));
    } else if (result.problem === "unauthorized") {
      goToLogin();
    }
    // jede andere Störung: beim nächsten Abholen bzw. Sichtbarwerden noch einmal
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list || unreadKey === "") return;
    const visible = new Set<string>();
    const flush = () => {
      if (document.visibilityState !== "visible" || visible.size === 0) return;
      const upTo = [...visible].sort(compareIds).pop();
      if (upTo) void markRead(upTo);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.messageId;
          if (!id) continue;
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        flush();
      },
      { root: list, threshold: 0.2 },
    );
    for (const id of unreadKey.split(",")) {
      const element = list.querySelector(`[data-message-id="${id}"]`);
      if (element) observer.observe(element);
    }
    document.addEventListener("visibilitychange", flush);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", flush);
    };
  }, [markRead, unreadKey]);

  // ---- Tastatur am Handy: der Chat endet an der Oberkante der Tastatur --------------------------
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = rootRef.current;
    if (!viewport || !root) return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const covered = window.innerHeight - viewport.height;
      const zoomed = Math.abs(viewport.scale - 1) > 0.01;
      if (!zoomed && covered > 120) {
        const top = root.getBoundingClientRect().top;
        const height = Math.max(220, Math.round(viewport.offsetTop + viewport.height - top - 8));
        root.style.height = `${height}px`;
        root.style.minHeight = "0px";
        root.dataset.keyboard = "open"; // die Überschrift der Seite macht dann Platz für die Nachrichten
      } else {
        root.style.height = "";
        root.style.minHeight = "";
        delete root.dataset.keyboard;
      }
    };
    const onChange = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    viewport.addEventListener("resize", onChange);
    viewport.addEventListener("scroll", onChange);
    return () => {
      viewport.removeEventListener("resize", onChange);
      viewport.removeEventListener("scroll", onChange);
      if (frame) cancelAnimationFrame(frame);
      root.style.height = "";
      root.style.minHeight = "";
      delete root.dataset.keyboard;
    };
  }, []);

  // ---- Dateien auf den Chat ziehen -------------------------------------------------------------
  const hasFiles = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

  const rows = useMemo(() => buildTimeline(messages, pending, { firstUnreadId: markerId }), [messages, pending, markerId]);
  const unreadSet = useMemo(() => new Set(unreadIds), [unreadIds]);
  const empty = messages.length === 0 && pending.length === 0;

  return (
    <div
      ref={rootRef}
      data-chat-root=""
      className="group/chat -mb-5 flex h-[calc(100dvh-var(--panel-header-h)-100px-env(safe-area-inset-bottom))] min-h-[320px] flex-col lg:-mb-8 lg:h-[calc(100dvh-var(--panel-header-h)-72px)] lg:min-h-[440px]"
    >
      <header className="shrink-0 pb-3 group-data-[keyboard=open]/chat:hidden lg:pb-5">
        <p className="hidden text-site-small font-semibold text-site-accent-text lg:block">{eyebrow}</p>
        <h1 className="text-[1.625rem] font-bold leading-[1.1] tracking-[-0.025em] text-site-fg-1 lg:mt-1 lg:text-site-headline">
          {t("title")}
        </h1>
      </header>

      <section
        aria-label={t("logLabel")}
        className="site-card relative flex min-h-0 max-w-[880px] flex-1 flex-col overflow-hidden"
        onDragEnter={(event) => {
          if (!canAttach || !hasFiles(event)) return;
          event.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(event) => {
          if (canAttach && hasFiles(event)) event.preventDefault();
        }}
        onDragLeave={(event) => {
          if (!canAttach || !hasFiles(event)) return;
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(event) => {
          if (!canAttach || !hasFiles(event)) return;
          event.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          composerRef.current?.addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-site-line px-4 py-3 sm:px-6">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-site-fg-1"
          >
            <svg viewBox="5 3.5 22 25" className="h-[22px] w-[22px]" focusable="false">
              <path d="M16 4.5L25.5 10V22L16 27.5L6.5 22V10L16 4.5Z" className="fill-site-accent" />
              <circle cx="16" cy="16" r="3.4" className="fill-site-fg-1" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="truncate text-[1rem] font-semibold leading-tight text-site-fg-1">{t("partner")}</p>
            <p className="truncate text-site-small text-site-fg-2">{t("partnerHint")}</p>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={listRef}
          tabIndex={0}
          role="log"
          aria-live="off"
          aria-label={t("title")}
          data-chat-list=""
          onScroll={onScroll}
          className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain px-3 [overflow-anchor:none] sm:px-6"
        >
          <div className={empty ? "flex min-h-full items-center py-4" : "py-4"}>
            {empty ? (
              <div className="mx-auto flex max-w-[400px] flex-col items-center px-2 py-8 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-site-peach text-site-accent-text">
                  <MessageCircle aria-hidden="true" className="h-7 w-7" strokeWidth={1.75} />
                </span>
                <h2 className="mt-4 text-[1.25rem] font-bold leading-tight tracking-[-0.02em] text-site-fg-1">
                  {t("empty.title")}
                </h2>
                <p className="mt-2 text-site-body text-site-fg-2">{t("empty.text")}</p>
              </div>
            ) : (
              <>
                <div className="flex min-h-11 flex-col items-center justify-center gap-1 pb-1 text-center">
                  {hasMore ? (
                    <>
                      <button
                        type="button"
                        data-load-older=""
                        onClick={() => void loadOlder()}
                        aria-disabled={loadingOlder || undefined}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-site-small font-semibold text-site-accent-text transition-colors duration-200 hover:bg-site-ink-1 hover:text-site-fg-1"
                      >
                        {loadingOlder ? (
                          <LoaderCircle aria-hidden="true" className="site-spin h-4 w-4" strokeWidth={2} />
                        ) : null}
                        {loadingOlder ? t("loadingOlder") : t("loadOlder")}
                      </button>
                      {olderFailed ? (
                        <p role="alert" className="text-site-small font-medium text-site-danger">
                          {t("olderFailed")}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-site-caption font-medium text-site-fg-3">{t("beginning")}</p>
                  )}
                </div>
                <ol>
                  {rows.map((row) => {
                    if (row.kind === "day") {
                      return (
                        <li key={row.key} className="mt-4 flex justify-center first:mt-1">
                          <span className="rounded-full bg-site-ink-3 px-3 py-1 text-site-caption font-semibold text-site-fg-2 shadow-[inset_0_0_0_1px_var(--color-site-line)]">
                            {dayText(row.day)}
                          </span>
                        </li>
                      );
                    }
                    if (row.kind === "unread") {
                      return (
                        <li key={row.key} data-unread-marker="" className="mt-4 flex items-center gap-3">
                          <span aria-hidden="true" className="h-px flex-1 bg-site-accent/40" />
                          <span className="text-site-caption font-bold uppercase tracking-[0.08em] text-site-accent-text">
                            {t("newMarker")}
                          </span>
                          <span aria-hidden="true" className="h-px flex-1 bg-site-accent/40" />
                        </li>
                      );
                    }
                    if (row.kind === "message") {
                      return (
                        <MessageRow
                          key={row.key}
                          message={row.message}
                          first={row.first}
                          last={row.last}
                          readUpTo={readUpTo}
                          mark={mark}
                          unread={unreadSet.has(row.message.id)}
                        />
                      );
                    }
                    return (
                      <PendingRow
                        key={row.key}
                        pending={row.pending}
                        first={row.first}
                        last={row.last}
                        mark={mark}
                        onRetry={() => retry(row.pending.key)}
                        onDiscard={() => discard(row.pending.key)}
                      />
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </div>

        {showJump ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <button
              type="button"
              onClick={jumpToBottom}
              data-jump-to-new=""
              className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-site-fg-1 px-4 text-site-small font-semibold text-site-ink-0 shadow-[0_12px_30px_-12px_rgb(21_18_15/0.6)]"
            >
              <ArrowDown aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
              {t("jumpToNew")}
            </button>
          </div>
        ) : null}
        </div>

        {connectionLost ? (
          <p
            role="status"
            className="flex shrink-0 items-center justify-center gap-2 border-t border-site-line bg-site-ink-3 px-4 py-2 text-site-small font-medium text-site-fg-2"
          >
            <WifiOff aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
            {t("offline")}
          </p>
        ) : null}

        <Composer ref={composerRef} onSend={send} canAttach={canAttach} />

        {dragging ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-site-accent-text bg-site-ink-2/95 text-site-fg-1"
          >
            <Upload className="h-8 w-8 text-site-accent-text" strokeWidth={1.75} />
            <p className="text-[1.125rem] font-semibold">{t("attach.drop")}</p>
          </div>
        ) : null}
      </section>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </div>
  );
}
