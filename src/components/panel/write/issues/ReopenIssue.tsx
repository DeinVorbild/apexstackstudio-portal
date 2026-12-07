"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { apiCall, goToLogin } from "../client-api";
import { Modal } from "../Modal";
import { useNotice } from "../Notice";
import { ISSUE_COMMENT_MAX, ISSUE_COMMENT_MIN, normalizeChatText } from "../rules";

/**
 * „Još ne radi“ zu einer Meldung im Stand „behoben“ oder „kein Fehler“: öffnet ein kleines Feld für
 * den Kommentar (Pflicht) und meldet den Fehler erneut. Hat sich der Stand inzwischen geändert
 * (409), lädt die Liste neu und eine Zeile erklärt es.
 */
export function ReopenIssue({ id, title }: { id: string; title: string }) {
  const t = useTranslations("issues.reopen");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // Abbrechen (Knopf, Escape, Klick daneben): schließen, und der Fokus kehrt zum Knopf zurück.
  const dismiss = () => {
    if (running.current) return;
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  const submit = async () => {
    if (running.current) return; // ein zweiter Klick löst nichts mehr aus
    const text = normalizeChatText(comment);
    if (text.length < ISSUE_COMMENT_MIN) {
      setFieldError(t("required"));
      field.current?.focus();
      return;
    }
    if (text.length > ISSUE_COMMENT_MAX) {
      setFieldError(t("tooLong", { max: ISSUE_COMMENT_MAX }));
      field.current?.focus();
      return;
    }
    running.current = true;
    setBusy(true);
    setFieldError(null);
    setError(null);
    const result = await apiCall<{ status: string }>(`/api/issues/${encodeURIComponent(id)}/reopen`, { json: { comment: text } });
    running.current = false;
    setBusy(false);
    if (result.ok) {
      setOpen(false);
      notice({ tone: "success", text: t("done", { title }) });
      router.refresh();
    } else if (result.problem === "unauthorized") {
      goToLogin();
    } else if (result.problem === "conflict" || result.problem === "notFound") {
      setOpen(false);
      notice({ tone: "info", text: result.problem === "conflict" ? t("conflict") : common("errors.notFound") });
      router.refresh();
    } else if (result.problem === "invalid" && result.fields?.comment) {
      setFieldError(result.fields.comment === "too_long" ? t("tooLong", { max: ISSUE_COMMENT_MAX }) : t("required"));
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

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => {
          setComment("");
          setFieldError(null);
          setError(null);
          setOpen(true);
        }}
        className={buttonClasses("secondary", "md", "w-full shrink-0 sm:w-auto")}
        data-reopen-issue={id}
      >
        {t("button")}
      </button>
      <Modal open={open} onDismiss={dismiss} title={t("title")} busy={busy} focus="first">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p className="mt-3 text-site-body text-site-fg-2 [overflow-wrap:anywhere]">{t("text", { title })}</p>
          <div className="mt-5">
            <label htmlFor={fieldId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
              {t("label")}
            </label>
            <textarea
              ref={field}
              id={fieldId}
              rows={4}
              value={comment}
              maxLength={ISSUE_COMMENT_MAX}
              required
              aria-required="true"
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={`${fieldId}-info`}
              onChange={(event) => {
                setComment(event.target.value);
                if (fieldError) setFieldError(null);
              }}
              className="site-input min-h-[96px] resize-y"
              data-reopen-comment=""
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
              <p className={`shrink-0 tabular-nums ${comment.length >= ISSUE_COMMENT_MAX ? "font-semibold text-site-danger" : "text-site-fg-3"}`}>
                {t("counter", { count: String(comment.length), max: String(ISSUE_COMMENT_MAX) })}
              </p>
            </div>
          </div>
          {error ? (
            <div role="alert" className="site-alert mt-4">
              <CircleAlert aria-hidden="true" strokeWidth={2} />
              <span>{error}</span>
            </div>
          ) : null}
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={dismiss} aria-disabled={busy || undefined} className={buttonClasses("secondary", "md", "w-full sm:w-auto")}>
              {common("cancel")}
            </button>
            <button type="submit" aria-disabled={busy || undefined} className={buttonClasses("primary", "md", "w-full sm:w-auto")} data-confirm-reopen="">
              {busy ? (
                <>
                  <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
                  {t("sending")}
                </>
              ) : (
                t("submit")
              )}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
