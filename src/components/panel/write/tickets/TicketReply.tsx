"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle, SendHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { apiCall, goToLogin } from "../client-api";
import { useNotice } from "../Notice";
import { TICKET_MESSAGE_MAX, TICKET_MESSAGE_MIN, newIdempotencyKey, normalizeChatText } from "../rules";

/**
 * Antwortfeld im Gespräch zu einem Ticket (Fassung 12) – inline unter dem Faden. Der Kunde schreibt
 * eine Antwort (1–2000 Zeichen); sie geht an ApexStack und erscheint nach dem Neuladen im Faden.
 * Hat sich der Stand inzwischen geschlossen (409), erklärt es eine Zeile und die Seite lädt neu.
 * `kind` wählt die Route: Störung (issues) oder Anfrage (requests).
 */
export function TicketReply({ kind, id }: { kind: "issue" | "request"; id: string }) {
  const t = useTranslations("writeCommon.conversation");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const fieldId = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const idempotencyKey = useRef<string | null>(null);

  const submit = async () => {
    if (running.current) return; // ein zweiter Klick löst nichts mehr aus
    const message = normalizeChatText(text);
    if (message.length < TICKET_MESSAGE_MIN) {
      setFieldError(t("required"));
      field.current?.focus();
      return;
    }
    if (message.length > TICKET_MESSAGE_MAX) {
      setFieldError(t("tooLong", { max: TICKET_MESSAGE_MAX }));
      field.current?.focus();
      return;
    }
    // Ein Schlüssel je Antwort: Wiederholen nach einem Fehler schickt denselben mit (kein Doppeleintrag).
    if (!idempotencyKey.current) idempotencyKey.current = newIdempotencyKey();
    running.current = true;
    setBusy(true);
    setFieldError(null);
    setError(null);
    const base = kind === "issue" ? "/api/issues" : "/api/requests";
    const result = await apiCall<{ id: string }>(`${base}/${encodeURIComponent(id)}/messages`, {
      json: { text: message },
      idempotencyKey: idempotencyKey.current,
    });
    running.current = false;
    setBusy(false);
    if (result.ok) {
      setText("");
      idempotencyKey.current = null;
      notice({ tone: "success", text: t("sent") });
      router.refresh();
    } else if (result.problem === "unauthorized") {
      goToLogin();
    } else if (result.problem === "conflict" || result.problem === "notFound") {
      idempotencyKey.current = null;
      notice({ tone: "info", text: result.problem === "conflict" ? t("closed") : common("errors.notFound") });
      router.refresh();
    } else if (result.problem === "invalid" && result.fields?.text) {
      setFieldError(result.fields.text === "too_long" ? t("tooLong", { max: TICKET_MESSAGE_MAX }) : t("required"));
      field.current?.focus();
    } else {
      setError(
        common(
          result.problem === "network"
            ? "errors.network"
            : result.problem === "rateLimited"
              ? "errors.rateLimited"
              : result.problem === "forbidden"
                ? "errors.forbidden"
                : result.problem === "invalid"
                  ? "errors.invalid"
                  : "errors.unavailable",
        ),
      );
    }
  };

  const atLimit = text.length >= TICKET_MESSAGE_MAX;

  return (
    <form
      className="mt-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      data-ticket-reply={id}
    >
      <label htmlFor={fieldId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
        {t("label")}
      </label>
      <textarea
        ref={field}
        id={fieldId}
        rows={3}
        value={text}
        maxLength={TICKET_MESSAGE_MAX}
        placeholder={t("placeholder")}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby={`${fieldId}-info`}
        onChange={(event) => {
          setText(event.target.value);
          if (fieldError) setFieldError(null);
        }}
        className="site-input min-h-[80px] resize-y"
        data-ticket-reply-text=""
      />
      <div id={`${fieldId}-info`} className="mt-2 flex items-start justify-between gap-3 text-site-small">
        <p role="alert" className="flex items-start gap-1.5 font-medium text-site-danger">
          {fieldError ? (
            <>
              <CircleAlert aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{fieldError}</span>
            </>
          ) : null}
        </p>
        <p className={`shrink-0 tabular-nums ${atLimit ? "font-semibold text-site-danger" : "text-site-fg-3"}`}>
          {t("counter", { count: String(text.length), max: String(TICKET_MESSAGE_MAX) })}
        </p>
      </div>
      {error ? (
        <div role="alert" className="site-alert mt-2">
          <CircleAlert aria-hidden="true" strokeWidth={2} />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-site-caption text-site-fg-3">{t("autoNote")}</p>
        <button
          type="submit"
          aria-disabled={busy || undefined}
          className={buttonClasses("primary", "md", "w-full shrink-0 sm:w-auto")}
          data-ticket-reply-send=""
        >
          {busy ? (
            <>
              <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
              {t("sending")}
            </>
          ) : (
            <>
              <SendHorizontal aria-hidden="true" className="h-[1.1em] w-[1.1em]" strokeWidth={2} />
              {t("send")}
            </>
          )}
        </button>
      </div>
    </form>
  );
}
