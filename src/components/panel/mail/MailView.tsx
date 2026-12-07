"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Download,
  File as FileIcon,
  Flag,
  FolderInput,
  Forward,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  PenLine,
  Reply,
  ReplyAll,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/Button";
import { goToLogin, type ApiResult } from "@/components/panel/write/client-api";
import { decimalMark, formatBytes } from "@/components/panel/write/format";
import { Composer, type ComposeMode, type ComposeRequest } from "./Composer";
import {
  attachmentUrl,
  displayName,
  frameUrl,
  isMailDown,
  loadFolders,
  loadList,
  loadMessage,
  moveMessages,
  setFlags,
  sortFolders,
  type Folder,
  type ListItem,
  type Mailbox,
  type Message,
  type SpecialUse,
} from "./client";

const FOLDER_ICONS: Record<SpecialUse, LucideIcon> = {
  inbox: Inbox,
  sent: Send,
  drafts: PenLine,
  trash: Trash2,
  junk: ShieldAlert,
  archive: Archive,
  flagged: Flag,
};

type Notice = { tone: "success" | "error"; text: string } | null;

/**
 * „E-pošta“: Postfächer des Kunden auf seiner Domain. Links die Ordner, in der Mitte die Liste,
 * rechts die geöffnete Mail. Am Handy jeweils eine Spalte (Liste ↔ Mail).
 *
 * Alles läuft über /api/mail; der Inhalt einer Mail steht in einem abgeschotteten Rahmen ohne
 * Skripte (/okvir/posta/…), externe Bilder erst nach einem Klick.
 */
export function MailView({ mailboxes }: { mailboxes: Mailbox[] }) {
  const t = useTranslations("email");
  const format = useFormatter();
  const mark = decimalMark(useLocale());
  const searchId = useId();

  const [mailboxId, setMailboxId] = useState(mailboxes[0]?.id ?? "");
  const mailbox = mailboxes.find((m) => m.id === mailboxId) ?? mailboxes[0]!;

  const [folders, setFolders] = useState<Folder[]>([]);
  const [folder, setFolder] = useState<string>("INBOX");
  const [items, setItems] = useState<ListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [listLoading, setListLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [messageLoading, setMessageLoading] = useState(false);
  const [messageError, setMessageError] = useState(false);
  const [images, setImages] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [mailDown, setMailDown] = useState(false);
  const [compose, setCompose] = useState<ComposeRequest | null>(null);
  const serial = useRef(0);
  const noticeRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);

  const currentFolder = folders.find((f) => f.path === folder) ?? null;
  const special = currentFolder?.specialUse ?? null;

  const fail = useCallback(
    (result: ApiResult<unknown>) => {
      if (result.ok) return;
      if (result.problem === "unauthorized") return goToLogin();
      if (isMailDown(result)) setMailDown(true);
      else setNotice({ tone: "error", text: t("errors.generic") });
    },
    [t],
  );

  const show = (next: Notice) => {
    setNotice(next);
    requestAnimationFrame(() => noticeRef.current?.focus());
  };

  // Ordner des Postfachs
  const refreshFolders = useCallback(async () => {
    const result = await loadFolders(mailboxId);
    if (!result.ok) return fail(result);
    setMailDown(false);
    setFolders(sortFolders(result.data.items));
    return result.data.items;
  }, [mailboxId, fail]);

  useEffect(() => {
    let alive = true;
    setFolders([]);
    setSelected(null);
    setMessage(null);
    setQuery("");
    setSearch("");
    void (async () => {
      const list = await refreshFolders();
      if (!alive || !list) return;
      setFolder(list.find((f) => f.specialUse === "inbox")?.path ?? list[0]?.path ?? "INBOX");
    })();
    return () => {
      alive = false;
    };
  }, [refreshFolders]);

  // Liste: erste Seite bei Wechsel von Postfach, Ordner oder Suche
  useEffect(() => {
    if (!folders.length) return;
    const controller = new AbortController();
    setListLoading(true);
    setItems([]);
    setPage(1);
    void loadList(mailboxId, folder, 1, search, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setListLoading(false);
      if (!result.ok) return fail(result);
      setMailDown(false);
      setItems(result.data.items);
      setTotal(result.data.total);
    });
    return () => controller.abort();
  }, [mailboxId, folder, search, folders.length, fail]);

  const loadMore = async () => {
    setListLoading(true);
    const next = page + 1;
    const result = await loadList(mailboxId, folder, next, search);
    setListLoading(false);
    if (!result.ok) return fail(result);
    setPage(next);
    setItems((prev) => [...prev, ...result.data.items.filter((i) => !prev.some((p) => p.uid === i.uid))]);
    setTotal(result.data.total);
  };

  // Mail öffnen
  const open = useCallback(
    async (uid: number, withImages = false) => {
      setSelected(uid);
      // am Handy ersetzt die Mail die Liste – nach oben zur Mail springen
      if (!withImages && window.matchMedia("(max-width: 1023px)").matches) {
        requestAnimationFrame(() => readerRef.current?.scrollIntoView({ block: "start" }));
      }
      setImages(withImages);
      setMessageLoading(true);
      setMessageError(false);
      const result = await loadMessage(mailboxId, folder, uid, withImages);
      setMessageLoading(false);
      if (!result.ok) {
        if (result.problem === "unauthorized") return goToLogin();
        if (isMailDown(result)) setMailDown(true);
        setMessage(null);
        setMessageError(true);
        return;
      }
      setMessage(result.data);
      // öffnen = gelesen: Liste und Ordnerzahl gleich mitziehen
      setItems((prev) => prev.map((i) => (i.uid === uid && !i.seen ? { ...i, seen: true } : i)));
      setFolders((prev) =>
        prev.map((f) => (f.path === folder && items.some((i) => i.uid === uid && !i.seen) ? { ...f, unseen: Math.max(0, f.unseen - 1) } : f)),
      );
    },
    [mailboxId, folder, items],
  );

  const removeFromList = (uid: number) => {
    setItems((prev) => prev.filter((i) => i.uid !== uid));
    setTotal((n) => Math.max(0, n - 1));
    setSelected(null);
    setMessage(null);
  };

  const toggleFlag = async () => {
    if (!message) return;
    const flagged = !message.flagged;
    const result = await setFlags(mailboxId, folder, [message.uid], { flagged });
    if (!result.ok) return fail(result);
    setMessage({ ...message, flagged });
    setItems((prev) => prev.map((i) => (i.uid === message.uid ? { ...i, flagged } : i)));
  };

  const markUnread = async () => {
    if (!message) return;
    const result = await setFlags(mailboxId, folder, [message.uid], { seen: false });
    if (!result.ok) return fail(result);
    setItems((prev) => prev.map((i) => (i.uid === message.uid ? { ...i, seen: false } : i)));
    setFolders((prev) => prev.map((f) => (f.path === folder ? { ...f, unseen: f.unseen + 1 } : f)));
    setSelected(null);
    setMessage(null);
    show({ tone: "success", text: t("notices.markedUnread") });
  };

  const remove = async () => {
    if (!message) return;
    const result = await moveMessages(mailboxId, folder, [message.uid], "trash");
    if (!result.ok) return fail(result);
    removeFromList(message.uid);
    void refreshFolders();
    show({ tone: "success", text: t("notices.deleted") });
  };

  const moveTo = async (target: string) => {
    if (!message || !target || target === folder) return;
    const result = await moveMessages(mailboxId, folder, [message.uid], target);
    if (!result.ok) return fail(result);
    removeFromList(message.uid);
    void refreshFolders();
    show({ tone: "success", text: t("notices.moved") });
  };

  const startCompose = (mode: ComposeMode) => {
    serial.current += 1;
    setCompose({ mode, source: mode === "new" ? null : message, serial: serial.current });
  };

  const folderName = (f: Folder) => (f.specialUse ? t(`folders.${f.specialUse}`) : f.name);

  const listDate = (iso: string | null) => {
    if (!iso) return "";
    const date = new Date(iso);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) return format.dateTime(date, { hour: "2-digit", minute: "2-digit" });
    if (date.getFullYear() === now.getFullYear()) return format.dateTime(date, { day: "numeric", month: "short" });
    return format.dateTime(date, { day: "numeric", month: "numeric", year: "numeric" });
  };

  const showSender = special === "sent" || special === "drafts";

  return (
    <div data-mail-view="">
      {/* Kopf: Postfach, Suche, neue Nachricht */}
      <div className="flex flex-wrap items-center gap-3">
        {mailboxes.length > 1 ? (
          <label className="relative min-w-0 max-w-full">
            <span className="sr-only">{t("mailboxLabel")}</span>
            <select
              value={mailboxId}
              onChange={(e) => setMailboxId(e.target.value)}
              className="site-input min-w-[240px] max-w-full appearance-none pr-11 font-semibold"
              data-mailbox-select=""
            >
              {mailboxes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.address}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-site-fg-2" strokeWidth={2} />
          </label>
        ) : (
          <p className="site-chip" data-tone="dark" data-mailbox-address="">
            <Mail aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
            {mailbox.address}
          </p>
        )}

        <form
          role="search"
          className="relative order-3 w-full sm:order-none sm:ml-auto sm:w-[320px]"
          onSubmit={(e) => {
            e.preventDefault();
            setSelected(null);
            setMessage(null);
            setSearch(query.trim());
          }}
        >
          <label htmlFor={searchId} className="sr-only">
            {t("search.label")}
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-site-fg-3" strokeWidth={2} />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value === "" && search) setSearch("");
            }}
            placeholder={t("search.placeholder")}
            maxLength={200}
            className="site-input pl-11"
            data-mail-search=""
          />
        </form>

        <Button onClick={() => startCompose("new")} data-mail-compose="">
          <PenLine aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          {t("compose")}
        </Button>
      </div>

      {mailbox.status === "error" && !mailDown ? (
        <p className="mt-4 flex items-center gap-2 text-site-small text-site-fg-2">
          <CircleAlert aria-hidden="true" className="h-4 w-4 text-site-danger" strokeWidth={2} />
          {t("status.error")}
        </p>
      ) : null}

      {mailDown ? (
        <div role="alert" className="site-alert mt-5" data-mail-down="">
          <CircleAlert aria-hidden="true" strokeWidth={2} />
          <span className="min-w-0 flex-1">{t("errors.mailUnavailable")}</span>
        </div>
      ) : null}

      {notice ? (
        <div
          ref={noticeRef}
          tabIndex={-1}
          role={notice.tone === "error" ? "alert" : "status"}
          className="site-alert mt-5 items-center"
          data-tone={notice.tone === "error" ? undefined : "info"}
          data-notice={notice.tone}
        >
          {notice.tone === "error" ? <CircleAlert aria-hidden="true" strokeWidth={2} /> : <CircleCheck aria-hidden="true" strokeWidth={2} />}
          <span className="min-w-0 flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t("search.clear")} className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-site-fg-2 hover:text-site-fg-1">
            <X aria-hidden="true" className="mt-0 h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      ) : null}

      {/* Ordner am Handy: waagerechte Leiste */}
      <nav aria-label={t("folders.label")} className={`mt-5 xl:hidden ${selected !== null ? "max-lg:hidden" : ""}`}>
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {folders.map((f) => (
            <li key={f.path} className="shrink-0">
              <button
                type="button"
                onClick={() => setFolder(f.path)}
                aria-current={f.path === folder ? "true" : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-site-small font-semibold transition-colors duration-200 ${
                  f.path === folder ? "bg-site-fg-1 text-site-ink-0" : "bg-site-ink-2 text-site-fg-2 shadow-[inset_0_0_0_1px_var(--color-site-line)]"
                }`}
              >
                {folderName(f)}
                {f.unseen > 0 && f.specialUse !== "trash" && f.specialUse !== "sent" ? (
                  <span className="rounded-full bg-site-accent px-1.5 text-[0.75rem] leading-5 text-site-on-accent">{f.unseen}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="site-card mt-4 grid min-h-[620px] overflow-hidden lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] xl:mt-6 xl:grid-cols-[216px_minmax(270px,320px)_minmax(0,1fr)]">
        {/* Ordner */}
        <nav aria-label={t("folders.label")} className="hidden border-r border-site-line bg-site-ink-1/40 p-3 xl:block" data-mail-folders="">
          <ul className="space-y-0.5">
            {folders.map((f) => {
              const Icon = f.specialUse ? FOLDER_ICONS[f.specialUse] : FolderInput;
              const active = f.path === folder;
              const showCount = f.unseen > 0 && f.specialUse !== "trash" && f.specialUse !== "sent";
              return (
                <li key={f.path}>
                  <button
                    type="button"
                    onClick={() => {
                      setFolder(f.path);
                      setSelected(null);
                      setMessage(null);
                    }}
                    aria-current={active ? "true" : undefined}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-full px-3.5 text-left text-site-small font-semibold transition-colors duration-200 ${
                      active ? "bg-site-fg-1 text-site-ink-0" : "text-site-fg-2 hover:bg-site-ink-3 hover:text-site-fg-1"
                    }`}
                  >
                    <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${active ? "text-site-accent" : ""}`} strokeWidth={2} />
                    <span className="min-w-0 flex-1 truncate">{folderName(f)}</span>
                    {showCount ? (
                      <span className={`text-[0.8125rem] ${active ? "text-site-ink-0" : "text-site-accent-text"}`}>
                        <span aria-hidden="true">{f.unseen}</span>
                        <span className="sr-only">{t("folders.unread", { count: f.unseen })}</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Liste */}
        <section aria-label={t("list.label")} className={`min-w-0 border-site-line lg:block lg:border-r ${selected !== null ? "hidden" : ""}`} data-mail-list="">
          {search ? (
            <p className="border-b border-site-line px-5 py-3 text-site-small text-site-fg-2">{t("search.results", { query: search })}</p>
          ) : null}
          {items.length === 0 && !listLoading ? (
            <p className="px-5 py-10 text-center text-site-small text-site-fg-2">{search ? t("list.emptySearch") : t("list.empty")}</p>
          ) : (
            <ul className="divide-y divide-site-line">
              {items.map((item) => {
                const who = showSender
                  ? t("list.to", { names: item.to.map((a) => displayName(a)).join(", ") })
                  : displayName(item.from) || t("list.unknownSender");
                const active = item.uid === selected;
                return (
                  <li key={item.uid}>
                    <button
                      type="button"
                      onClick={() => void open(item.uid)}
                      aria-current={active ? "true" : undefined}
                      data-mail-item={item.uid}
                      className={`relative block w-full px-5 py-3.5 text-left transition-colors duration-200 ${active ? "bg-site-peach/60" : "hover:bg-site-ink-1/60"}`}
                    >
                      {!item.seen ? <span aria-hidden="true" className="absolute left-2 top-[22px] h-2 w-2 rounded-full bg-site-accent" /> : null}
                      <span className="flex items-baseline gap-2">
                        <span className={`min-w-0 flex-1 truncate text-[0.9375rem] ${item.seen ? "font-medium text-site-fg-2" : "font-bold text-site-fg-1"}`}>{who}</span>
                        <span className="shrink-0 text-[0.8125rem] text-site-fg-3">{listDate(item.date)}</span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5">
                        <span className={`min-w-0 flex-1 truncate text-site-small ${item.seen ? "text-site-fg-2" : "font-semibold text-site-fg-1"}`}>
                          {item.subject || t("list.noSubject")}
                        </span>
                        {item.hasAttachments ? <Paperclip aria-label={t("list.attachment")} className="h-3.5 w-3.5 shrink-0 text-site-fg-3" strokeWidth={2} /> : null}
                        {item.flagged ? <Flag aria-label={t("list.flagged")} className="h-3.5 w-3.5 shrink-0 fill-site-accent text-site-accent" strokeWidth={2} /> : null}
                      </span>
                      {item.preview ? <span className="mt-0.5 line-clamp-1 text-[0.8125rem] text-site-fg-3">{item.preview}</span> : null}
                      {!item.seen ? <span className="sr-only">{t("list.unread")}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {listLoading ? <p className="px-5 py-6 text-center text-site-small text-site-fg-3">{t("list.loading")}</p> : null}
          {!listLoading && items.length < total ? (
            <div className="p-4 text-center">
              <Button variant="secondary" onClick={() => void loadMore()}>
                {t("list.more")}
              </Button>
            </div>
          ) : null}
        </section>

        {/* Geöffnete Mail */}
        <section ref={readerRef} aria-label={message?.subject || t("reader.frameTitle")} className={`min-w-0 lg:block ${selected === null ? "hidden" : ""}`} data-mail-reader="">
          {selected === null ? (
            <div className="flex h-full min-h-[420px] flex-col items-center justify-center gap-3 p-8 text-center text-site-fg-3">
              <MailOpen aria-hidden="true" className="h-10 w-10" strokeWidth={1.5} />
              <p className="text-site-small">{t("reader.empty")}</p>
            </div>
          ) : (
            <div className="p-5 sm:p-7">
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setMessage(null);
                }}
                className="-ml-2 mb-3 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-site-small font-semibold text-site-fg-2 hover:text-site-fg-1 lg:hidden"
              >
                <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                {t("reader.back")}
              </button>

              {messageLoading && !message ? <p className="text-site-small text-site-fg-3">{t("list.loading")}</p> : null}
              {messageError ? (
                <div role="alert" className="site-alert">
                  <CircleAlert aria-hidden="true" strokeWidth={2} />
                  <span>{t("reader.loadError")}</span>
                </div>
              ) : null}

              {message ? (
                <Reader
                  key={`${mailboxId}:${message.folder}:${message.uid}:${images ? 1 : 0}`}
                  mailboxId={mailboxId}
                  message={message}
                  images={images}
                  folders={folders}
                  currentSpecial={special}
                  folderName={folderName}
                  mark={mark}
                  onShowImages={() => void open(message.uid, true)}
                  onReply={() => startCompose("reply")}
                  onReplyAll={() => startCompose("replyAll")}
                  onForward={() => startCompose("forward")}
                  onFlag={() => void toggleFlag()}
                  onUnread={() => void markUnread()}
                  onDelete={() => void remove()}
                  onMove={(to) => void moveTo(to)}
                />
              ) : null}
            </div>
          )}
        </section>
      </div>

      <Composer
        request={compose}
        mailbox={mailbox}
        onClose={() => setCompose(null)}
        onSent={(savedToSent) => {
          setCompose(null);
          show({ tone: "success", text: savedToSent ? t("notices.sent") : t("notices.sentNoCopy") });
          void refreshFolders();
          if (special === "sent") setSearch((s) => s); // Liste bleibt; Zähler oben aktualisiert
        }}
      />
    </div>
  );
}

function Reader({
  mailboxId,
  message,
  images,
  folders,
  currentSpecial,
  folderName,
  mark,
  onShowImages,
  onReply,
  onReplyAll,
  onForward,
  onFlag,
  onUnread,
  onDelete,
  onMove,
}: {
  mailboxId: string;
  message: Message;
  images: boolean;
  folders: Folder[];
  currentSpecial: SpecialUse | null;
  folderName: (f: Folder) => string;
  mark: "," | ".";
  onShowImages: () => void;
  onReply: () => void;
  onReplyAll: () => void;
  onForward: () => void;
  onFlag: () => void;
  onUnread: () => void;
  onDelete: () => void;
  onMove: (to: string) => void;
}) {
  const t = useTranslations("email");
  const tc = useTranslations("writeCommon");
  const format = useFormatter();
  const frame = useRef<HTMLIFrameElement>(null);
  const moveId = useId();

  // Höhe des Rahmens = Höhe des Inhalts (gleiche Herkunft, im Rahmen selbst läuft kein Skript)
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let observer: ResizeObserver | null = null;
    const fit = () => {
      const doc = el.contentDocument;
      if (!doc?.documentElement) return;
      el.style.height = `${Math.max(120, doc.documentElement.scrollHeight + 4)}px`;
    };
    const onLoad = () => {
      fit();
      const doc = el.contentDocument;
      if (doc?.documentElement && typeof ResizeObserver !== "undefined") {
        observer?.disconnect();
        observer = new ResizeObserver(fit);
        observer.observe(doc.documentElement);
      }
    };
    el.addEventListener("load", onLoad);
    return () => {
      el.removeEventListener("load", onLoad);
      observer?.disconnect();
    };
  }, []);

  const people = (list: { name: string | null; address: string }[]) =>
    list.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(", ");
  const moveTargets = folders.filter((f) => f.path !== message.folder && f.specialUse !== "drafts");
  const canReplyAll = message.to.length + message.cc.length > 1;

  return (
    <article data-mail-message={message.uid}>
      <h2 className="text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-site-fg-1 sm:text-[1.625rem]">
        {message.subject || t("list.noSubject")}
      </h2>

      <div className="mt-4 flex flex-wrap items-start gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-site-peach font-site-display text-site-body font-bold text-site-accent-deep">
            {(displayName(message.from) || "?").slice(0, 1).toUpperCase()}
          </span>
          <dl className="min-w-0 text-site-small">
            <div className="flex gap-1.5">
              <dt className="sr-only">{t("reader.from")}</dt>
              <dd className="min-w-0 truncate">
                <span className="font-semibold text-site-fg-1">{displayName(message.from) || t("list.unknownSender")}</span>
                {message.from?.name ? <span className="text-site-fg-3"> &lt;{message.from.address}&gt;</span> : null}
              </dd>
            </div>
            {message.to.length ? (
              <div className="flex gap-1.5 text-site-fg-2">
                <dt>{t("reader.to")}:</dt>
                <dd className="min-w-0 break-words">{people(message.to)}</dd>
              </div>
            ) : null}
            {message.cc.length ? (
              <div className="flex gap-1.5 text-site-fg-2">
                <dt>{t("reader.cc")}:</dt>
                <dd className="min-w-0 break-words">{people(message.cc)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        {message.date ? (
          <p className="text-[0.8125rem] text-site-fg-3">
            <span className="sr-only">{t("reader.date")}: </span>
            {format.dateTime(new Date(message.date), { dateStyle: "medium", timeStyle: "short" })}
          </p>
        ) : null}
      </div>

      {/* Aktionen */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-y border-site-line py-3" data-mail-actions="">
        <ActionButton icon={Reply} label={t("reader.reply")} onClick={onReply} primary />
        {canReplyAll ? <ActionButton icon={ReplyAll} label={t("reader.replyAll")} onClick={onReplyAll} /> : null}
        <ActionButton icon={Forward} label={t("reader.forward")} onClick={onForward} />
        <span className="mx-1 hidden h-6 w-px bg-site-line sm:block" aria-hidden="true" />
        <ActionButton icon={Flag} label={message.flagged ? t("reader.unflag") : t("reader.flag")} onClick={onFlag} iconOnly pressed={message.flagged} />
        <ActionButton icon={Mail} label={t("reader.markUnread")} onClick={onUnread} iconOnly />
        {currentSpecial !== "trash" ? <ActionButton icon={Trash2} label={t("reader.delete")} onClick={onDelete} iconOnly /> : null}
        {moveTargets.length ? (
          <label className="relative ml-auto">
            <span className="sr-only">{t("reader.moveLabel")}</span>
            <select
              id={moveId}
              value=""
              onChange={(e) => onMove(e.target.value)}
              className="min-h-11 appearance-none rounded-full bg-transparent pl-10 pr-9 text-site-small font-semibold text-site-fg-2 shadow-[inset_0_0_0_1px_var(--color-site-line)] hover:text-site-fg-1"
              data-mail-move=""
            >
              <option value="">{t("reader.move")}</option>
              {moveTargets.map((f) => (
                <option key={f.path} value={f.path}>
                  {folderName(f)}
                </option>
              ))}
            </select>
            <FolderInput aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-site-fg-2" strokeWidth={2} />
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-site-fg-3" strokeWidth={2} />
          </label>
        ) : null}
      </div>

      {message.hasRemoteImages && !images ? (
        <div className="site-alert mt-4 items-center" data-tone="info" data-mail-images="">
          <ShieldAlert aria-hidden="true" strokeWidth={2} />
          <span className="min-w-0 flex-1">{t("reader.remoteImages")}</span>
          <button type="button" onClick={onShowImages} className="shrink-0 text-site-small font-semibold text-site-accent-text underline-offset-4 hover:underline">
            {t("reader.showImages")}
          </button>
        </div>
      ) : null}

      <iframe
        ref={frame}
        title={t("reader.frameTitle")}
        src={frameUrl(mailboxId, message.folder, message.uid, images)}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        className="mt-5 block h-[320px] w-full rounded-xl bg-white"
        data-mail-frame=""
      />

      {message.attachments.length ? (
        <section className="mt-6" aria-label={t("reader.attachments", { count: message.attachments.length })}>
          <p className="site-label">{t("reader.attachments", { count: message.attachments.length })}</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {message.attachments.map((a) => (
              <li key={a.id}>
                <a
                  href={attachmentUrl(mailboxId, message.folder, message.uid, a.id)}
                  download={a.filename}
                  className="flex min-h-14 items-center gap-3 rounded-2xl bg-site-ink-1/60 px-4 py-2.5 shadow-[inset_0_0_0_1px_var(--color-site-line)] transition-colors duration-200 hover:bg-site-ink-3"
                  aria-label={tc("downloadNamed", { name: a.filename })}
                  data-mail-attachment={a.id}
                >
                  <FileIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-site-fg-2" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-site-small font-semibold text-site-fg-1">{a.filename}</span>
                    <span className="block text-[0.8125rem] text-site-fg-3">{formatBytes(a.sizeBytes, mark)}</span>
                  </span>
                  <Download aria-hidden="true" className="h-4 w-4 shrink-0 text-site-fg-2" strokeWidth={2} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  primary = false,
  iconOnly = false,
  pressed,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  primary?: boolean;
  iconOnly?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={iconOnly ? label : undefined}
      aria-pressed={pressed}
      title={iconOnly ? label : undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-site-small font-semibold transition-colors duration-200 ${
        iconOnly ? "w-11" : "px-4"
      } ${
        primary
          ? "bg-site-fg-1 text-site-ink-0 hover:bg-site-accent hover:text-site-on-accent"
          : pressed
            ? "bg-site-peach text-site-accent-deep"
            : "text-site-fg-2 shadow-[inset_0_0_0_1px_var(--color-site-line)] hover:bg-site-ink-3 hover:text-site-fg-1"
      }`}
    >
      <Icon aria-hidden="true" className={`h-4 w-4 ${pressed ? "fill-site-accent text-site-accent" : ""}`} strokeWidth={2} />
      {iconOnly ? null : label}
    </button>
  );
}
