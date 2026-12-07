"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { apiCall, goToLogin } from "../client-api";
import { Modal } from "../Modal";
import { useNotice } from "../Notice";
import { COMMENT_MAX } from "../rules";

type Decision = "approve" | "changes";

/**
 * „Odobri“ und „Zatraži izmjene“ zu einer offenen Freigabe. Beides öffnet eine Rückfrage mit
 * Kommentarfeld – beim Freigeben freiwillig, bei Änderungen Pflicht (bis 2000 Zeichen).
 */
export function RespondApproval({ id, title }: { id: string; title: string }) {
  const t = useTranslations("approvals");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const fieldId = useId();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const approveButton = useRef<HTMLButtonElement>(null);
  const changesButton = useRef<HTMLButtonElement>(null);

  // Abbrechen (Knopf, Escape, Klick daneben): schließen, und der Fokus kehrt zum auslösenden Knopf zurück.
  const dismiss = () => {
    if (running.current) return;
    const back = decision === "approve" ? approveButton : changesButton;
    setDecision(null);
    requestAnimationFrame(() => back.current?.focus());
  };

  const start = (next: Decision) => {
    setComment("");
    setFieldError(null);
    setError(null);
    setDecision(next);
  };

  const submit = async () => {
    if (running.current || !decision) return;
    const text = comment.replace(/\r\n?/g, "\n").trim();
    if (decision === "changes" && text.length === 0) {
      setFieldError(t("dialog.required"));
      field.current?.focus();
      return;
    }
    if (text.length > COMMENT_MAX) {
      setFieldError(t("dialog.tooLong", { max: COMMENT_MAX }));
      field.current?.focus();
      return;
    }
    running.current = true;
    setBusy(true);
    setFieldError(null);
    setError(null);
    const result = await apiCall<{ status: string }>(`/api/approvals/${encodeURIComponent(id)}/respond`, {
      json: text ? { decision, comment: text } : { decision },
    });
    running.current = false;
    setBusy(false);
    if (result.ok) {
      setDecision(null);
      notice({
        tone: "success",
        text: decision === "approve" ? t("result.approved", { title }) : t("result.changes", { title }),
      });
      router.refresh();
    } else if (result.problem === "unauthorized") {
      goToLogin();
    } else if (result.problem === "conflict" || result.problem === "notFound") {
      setDecision(null);
      notice({ tone: "info", text: result.problem === "conflict" ? t("result.conflict") : common("errors.notFound") });
      router.refresh();
    } else if (result.problem === "invalid" && result.fields?.comment) {
      setFieldError(
        result.fields.comment === "too_long" ? t("dialog.tooLong", { max: COMMENT_MAX }) : t("dialog.required"),
      );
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

  const approving = decision === "approve";
  return (
    <>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
        <button ref={approveButton} type="button" onClick={() => start("approve")} className={buttonClasses("primary", "md", "w-full sm:w-auto")} data-approve={id}>
          {t("approve")}
        </button>
        <button ref={changesButton} type="button" onClick={() => start("changes")} className={buttonClasses("secondary", "md", "w-full sm:w-auto")} data-changes={id}>
          {t("changes")}
        </button>
      </div>

      <Modal
        open={decision !== null}
        onDismiss={dismiss}
        title={approving ? t("dialog.approveTitle") : t("dialog.changesTitle")}
        busy={busy}
        focus={approving ? "title" : "first"}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p className="mt-3 text-site-body text-site-fg-2">
            {approving ? t("dialog.approveText", { title }) : t("dialog.changesText", { title })}
          </p>
          <div className="mt-5">
            <label htmlFor={fieldId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
              {approving ? t("dialog.approveComment") : t("dialog.changesComment")}
            </label>
            <textarea
              ref={field}
              id={fieldId}
              rows={approving ? 3 : 5}
              value={comment}
              maxLength={COMMENT_MAX}
              required={!approving}
              autoFocus={!approving}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={`${fieldId}-info`}
              onChange={(event) => {
                setComment(event.target.value);
                if (fieldError) setFieldError(null);
              }}
              className="site-input min-h-[96px] resize-y"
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
              <p className={`shrink-0 tabular-nums ${comment.length >= COMMENT_MAX ? "font-semibold text-site-danger" : "text-site-fg-3"}`}>
                {t("dialog.counter", { count: String(comment.length), max: String(COMMENT_MAX) })}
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
            <button
              type="button"
              onClick={dismiss}
              aria-disabled={busy || undefined}
              className={buttonClasses("secondary", "md", "w-full sm:w-auto")}
            >
              {common("cancel")}
            </button>
            <button type="submit" aria-disabled={busy || undefined} className={buttonClasses("primary", "md", "w-full sm:w-auto")} data-confirm-respond="">
              {busy ? (
                <>
                  <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
                  {t("dialog.sending")}
                </>
              ) : approving ? (
                t("dialog.approveSubmit")
              ) : (
                t("dialog.changesSubmit")
              )}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
