"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Button, buttonClasses } from "@/components/Button";
import { FieldError } from "@/components/panel/write/FormBits";
import { decimalMark, formatBytes } from "@/components/panel/write/format";
import { goToLogin } from "@/components/panel/write/client-api";
import {
  MAIL_ATTACHMENTS_MAX,
  MAIL_ATTACHMENTS_MAX_BYTES,
  MAIL_MAX_RECIPIENTS,
  parseRecipients,
  prefixedSubject,
} from "./rules";
import { displayName, isMailDown, sendMessage, type Address, type Mailbox, type Message } from "./client";

export type ComposeMode = "new" | "reply" | "replyAll" | "forward";

export interface ComposeRequest {
  mode: ComposeMode;
  source: Message | null;
  /** jedes Öffnen bekommt eine neue Nummer – so beginnt das Formular frisch */
  serial: number;
}

function joinAddresses(list: Address[]): string {
  return list.map((a) => a.address).join(", ");
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

/**
 * Neue Nachricht, Antwort und Weiterleitung – als großes natives <dialog>. Gesendet wird über das
 * Postfach, das gerade offen ist (Absender ist immer diese Adresse).
 */
export function Composer({
  request,
  mailbox,
  onClose,
  onSent,
}: {
  request: ComposeRequest | null;
  mailbox: Mailbox;
  onClose: () => void;
  onSent: (savedToSent: boolean) => void;
}) {
  const t = useTranslations("email.composer");
  const te = useTranslations("email.errors");
  const tc = useTranslations("writeCommon");
  const tr = useTranslations("email.reader");
  const format = useFormatter();
  const mark = decimalMark(useLocale());
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = { to: useId(), cc: useId(), bcc: useId(), subject: useId(), text: useId(), hint: useId() };

  const initial = useMemo(() => {
    const src = request?.source ?? null;
    const mode = request?.mode ?? "new";
    if (!src || mode === "new") return { to: "", cc: "", subject: "", text: "", inReplyTo: undefined as string | undefined };
    const date = src.date ? format.dateTime(new Date(src.date), { dateStyle: "medium", timeStyle: "short" }) : "";
    const original = src.text ?? "";
    if (mode === "forward") {
      const header = [
        t("forwardHeader"),
        `${t("from")}: ${src.from ? `${displayName(src.from)} <${src.from.address}>` : ""}`,
        date ? `${tr("date")}: ${date}` : "",
        `${t("subject")}: ${src.subject}`,
        `${t("to")}: ${joinAddresses(src.to)}`,
      ]
        .filter(Boolean)
        .join("\n");
      return { to: "", cc: "", subject: prefixedSubject("Fwd", src.subject), text: `\n\n${header}\n\n${original}`, inReplyTo: undefined };
    }
    const own = mailbox.address.toLowerCase();
    const replyTo = src.replyTo.length ? src.replyTo : src.from ? [src.from] : [];
    const others =
      mode === "replyAll"
        ? [...src.to, ...src.cc].filter((a) => a.address.toLowerCase() !== own && !replyTo.some((r) => r.address.toLowerCase() === a.address.toLowerCase()))
        : [];
    return {
      to: joinAddresses(replyTo),
      cc: joinAddresses(others),
      subject: prefixedSubject("Re", src.subject),
      text: `\n\n${t("quoteHeader", { date, name: displayName(src.from) })}\n${quote(original)}`,
      inReplyTo: src.messageId ?? undefined,
    };
  }, [request, mailbox.address, format, t, tr]);

  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Partial<Record<"to" | "cc" | "bcc" | "body" | "files" | "send", string>>>({});
  const [sending, setSending] = useState(false);
  const idempotency = useRef<string>("");

  // Neues Öffnen: Felder aus der Vorlage
  useEffect(() => {
    if (!request) return;
    setTo(initial.to);
    setCc(initial.cc);
    setBcc("");
    setShowCc(initial.cc !== "");
    setSubject(initial.subject);
    setText(initial.text);
    setFiles([]);
    setErrors({});
    setSending(false);
    idempotency.current = crypto.randomUUID();
  }, [request, initial]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (request && !d.open) {
      d.showModal();
      const target = request.mode === "new" || request.mode === "forward" ? `#${CSS.escape(ids.to)}` : `#${CSS.escape(ids.text)}`;
      const field = d.querySelector<HTMLInputElement | HTMLTextAreaElement>(target);
      field?.focus();
      if (field instanceof HTMLTextAreaElement) field.setSelectionRange(0, 0);
    }
    if (!request && d.open) d.close();
  }, [request, ids.to, ids.text]);

  const total = files.reduce((n, f) => n + f.size, 0);
  const dirty = request !== null && (to !== initial.to || cc !== initial.cc || bcc !== "" || subject !== initial.subject || text !== initial.text || files.length > 0);

  const dismiss = () => {
    if (sending) return;
    if (dirty && !window.confirm(t("discardConfirm"))) return;
    onClose();
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    if (next.length > MAIL_ATTACHMENTS_MAX) {
      setErrors((e) => ({ ...e, files: t("errors.tooMany") }));
      return;
    }
    if (next.reduce((n, f) => n + f.size, 0) > MAIL_ATTACHMENTS_MAX_BYTES) {
      setErrors((e) => ({ ...e, files: t("errors.tooLarge") }));
      return;
    }
    setErrors((e) => ({ ...e, files: undefined }));
    setFiles(next);
  };

  const submit = async () => {
    const found: typeof errors = {};
    const pTo = parseRecipients(to);
    const pCc = parseRecipients(cc);
    const pBcc = parseRecipients(bcc);
    if (pTo.invalid[0]) found.to = t("errors.toInvalid", { address: pTo.invalid[0] });
    else if (pTo.addresses.length === 0) found.to = t("errors.toRequired");
    else if (pTo.addresses.length > MAIL_MAX_RECIPIENTS) found.to = t("errors.tooManyRecipients");
    if (pCc.invalid[0]) found.cc = t("errors.toInvalid", { address: pCc.invalid[0] });
    else if (pCc.addresses.length > MAIL_MAX_RECIPIENTS) found.cc = t("errors.tooManyRecipients");
    if (pBcc.invalid[0]) found.bcc = t("errors.toInvalid", { address: pBcc.invalid[0] });
    else if (pBcc.addresses.length > MAIL_MAX_RECIPIENTS) found.bcc = t("errors.tooManyRecipients");
    if (subject.trim() === "" && text.trim() === "") found.body = t("errors.empty");
    if (found.cc || found.bcc) setShowCc(true);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSending(true);
    const result = await sendMessage(
      mailbox.id,
      { to: pTo.addresses, cc: pCc.addresses, bcc: pBcc.addresses, subject: subject.trim(), text, inReplyTo: initial.inReplyTo },
      files,
      idempotency.current,
    );
    setSending(false);
    if (result.ok) {
      onSent(result.data.savedToSent);
      return;
    }
    if (result.problem === "unauthorized") return goToLogin();
    let message: string;
    if (isMailDown(result)) message = te("mailUnavailable");
    else if (result.problem === "tooLarge") message = t("errors.tooLarge");
    else if (result.problem === "invalid" && result.fields?.to) message = t("errors.toRequired");
    else if (result.problem === "network" || result.problem === "rateLimited" || result.problem === "forbidden" || result.problem === "invalid" || result.problem === "notFound")
      message = tc(`errors.${result.problem}`);
    else message = tc("errors.unavailable");
    setErrors({ send: message });
  };

  const title = request?.mode === "forward" ? t("titleForward") : request?.mode === "reply" || request?.mode === "replyAll" ? t("titleReply") : t("title");

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      data-mail-composer=""
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="m-auto h-[min(calc(100dvh-24px),820px)] w-[min(calc(100vw-24px),780px)] max-w-none overflow-visible rounded-site-card border-0 bg-transparent p-0 text-site-fg-1 backdrop:bg-[rgb(21_18_15/0.42)] open:animate-[site-pop_0.24s_var(--ease-site-ui)]"
    >
      {request ? (
        <form
          className="flex h-full flex-col overflow-hidden rounded-site-card bg-site-ink-2 shadow-[0_0_0_1px_var(--color-site-line),0_30px_80px_-30px_rgb(21_18_15/0.5)]"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="flex items-center justify-between gap-3 border-b border-site-line px-5 py-3 sm:px-7">
            <h2 className="text-site-tile text-site-fg-1">{title}</h2>
            <button
              type="button"
              onClick={dismiss}
              aria-label={tc("close")}
              className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-site-fg-2 hover:bg-site-ink-3 hover:text-site-fg-1"
            >
              <X aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4 sm:px-7">
            <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 sm:grid-cols-[110px_minmax(0,1fr)]">
              <span className="text-site-small font-semibold text-site-fg-2">{t("from")}</span>
              <p className="truncate text-site-small text-site-fg-1" data-mail-from="">
                {mailbox.displayName ? `${mailbox.displayName} <${mailbox.address}>` : mailbox.address}
              </p>

              <label htmlFor={ids.to} className="text-site-small font-semibold text-site-fg-2">
                {t("to")}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={ids.to}
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  aria-invalid={errors.to ? true : undefined}
                  aria-describedby={ids.hint}
                  className="site-input"
                  data-mail-to=""
                />
                {!showCc ? (
                  <button type="button" onClick={() => setShowCc(true)} className="shrink-0 whitespace-nowrap text-site-small font-semibold text-site-accent-text hover:text-site-fg-1">
                    {t("showCc")}
                  </button>
                ) : null}
              </div>
              {errors.to ? (
                <div className="col-start-2">
                  <FieldError text={errors.to} flush />
                </div>
              ) : null}

              {showCc ? (
                <>
                  <label htmlFor={ids.cc} className="text-site-small font-semibold text-site-fg-2">
                    {t("cc")}
                  </label>
                  <input id={ids.cc} type="text" inputMode="email" value={cc} onChange={(e) => setCc(e.target.value)} aria-invalid={errors.cc ? true : undefined} className="site-input" />
                  {errors.cc ? (
                    <div className="col-start-2">
                      <FieldError text={errors.cc} flush />
                    </div>
                  ) : null}
                  <label htmlFor={ids.bcc} className="text-site-small font-semibold text-site-fg-2">
                    {t("bcc")}
                  </label>
                  <input id={ids.bcc} type="text" inputMode="email" value={bcc} onChange={(e) => setBcc(e.target.value)} aria-invalid={errors.bcc ? true : undefined} className="site-input" />
                  {errors.bcc ? (
                    <div className="col-start-2">
                      <FieldError text={errors.bcc} flush />
                    </div>
                  ) : null}
                </>
              ) : null}

              <span />
              <p id={ids.hint} className="-mt-1 text-[0.8125rem] text-site-fg-3">
                {t("recipientsHint")}
              </p>

              <label htmlFor={ids.subject} className="text-site-small font-semibold text-site-fg-2">
                {t("subject")}
              </label>
              <input id={ids.subject} type="text" value={subject} maxLength={500} onChange={(e) => setSubject(e.target.value)} className="site-input" data-mail-subject="" />
            </div>

            <label htmlFor={ids.text} className="sr-only">
              {t("text")}
            </label>
            <textarea
              id={ids.text}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={errors.body ? true : undefined}
              className="site-input mt-4 min-h-[220px] flex-1 resize-none font-[inherit] leading-relaxed"
              data-mail-text=""
            />
            {errors.body ? <FieldError text={errors.body} /> : null}

            {request.mode === "forward" && request.source && request.source.attachments.length > 0 ? (
              <p className="mt-3 text-site-small text-site-fg-2">{t("forwardNote")}</p>
            ) : null}

            {files.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2" data-mail-attachments="">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="site-chip max-w-full gap-1 pr-1">
                    <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="truncate">{file.name}</span>
                    <span className="shrink-0 text-site-fg-3">{formatBytes(file.size, mark)}</span>
                    <button
                      type="button"
                      onClick={() => setFiles(files.filter((_, i) => i !== index))}
                      aria-label={t("removeAttachment", { name: file.name })}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-site-ink-3"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {files.length > 0 ? <p className="mt-2 text-[0.8125rem] text-site-fg-3">{t("attachmentsTotal", { size: formatBytes(total, mark) })}</p> : null}
            {errors.files ? <FieldError text={errors.files} /> : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-site-line px-5 py-3 sm:px-7">
            {errors.send ? (
              <div className="w-full">
                <FieldError text={errors.send} flush />
              </div>
            ) : null}
            <Button type="submit" disabled={sending} data-mail-send="">
              <Send aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
              {sending ? t("sending") : t("send")}
            </Button>
            <input ref={fileInput} type="file" multiple className="sr-only" tabIndex={-1} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} data-mail-file="" />
            <button type="button" onClick={() => fileInput.current?.click()} className={buttonClasses("secondary", "md")} disabled={sending}>
              <Paperclip aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
              {t("attach")}
            </button>
            <button type="button" onClick={dismiss} disabled={sending} className="ml-auto min-h-11 text-site-small font-semibold text-site-fg-2 hover:text-site-fg-1">
              {t("discard")}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
