"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { apiCall, goToLogin } from "../client-api";
import { Modal } from "../Modal";
import { useNotice } from "../Notice";

/**
 * „Povuci zahtjev“ mit Rückfrage – nur solange die Anfrage noch im Stand „sent“ ist. Hat ApexStack
 * inzwischen geantwortet (409), lädt die Liste neu und eine Zeile erklärt es.
 */
export function WithdrawRequest({ id, title }: { id: string; title: string }) {
  const t = useTranslations("addons.withdraw");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  // Abbrechen (Knopf, Escape, Klick daneben): schließen, und der Fokus kehrt zum Knopf zurück.
  const dismiss = () => {
    if (running.current) return;
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  const withdraw = async () => {
    if (running.current) return; // ein zweiter Klick löst nichts mehr aus
    running.current = true;
    setBusy(true);
    setError(null);
    const result = await apiCall<{ status: string }>(`/api/requests/${encodeURIComponent(id)}/withdraw`, { method: "POST" });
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
    } else {
      setError(
        common(
          result.problem === "network"
            ? "errors.network"
            : result.problem === "rateLimited"
              ? "errors.rateLimited"
              : result.problem === "forbidden"
                ? "errors.forbidden"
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
          setError(null);
          setOpen(true);
        }}
        className={buttonClasses("secondary", "md", "w-full sm:w-auto")}
        data-withdraw-request={id}
      >
        {t("button")}
      </button>
      <Modal open={open} onDismiss={dismiss} title={t("title")} busy={busy}>
        <p className="mt-3 text-site-body text-site-fg-2 [overflow-wrap:anywhere]">{t("text", { title })}</p>
        {error ? (
          <div role="alert" className="site-alert mt-4">
            <CircleAlert aria-hidden="true" strokeWidth={2} />
            <span>{error}</span>
          </div>
        ) : null}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={dismiss} aria-disabled={busy || undefined} className={buttonClasses("secondary", "md")}>
            {common("cancel")}
          </button>
          <button
            type="button"
            onClick={() => void withdraw()}
            aria-disabled={busy || undefined}
            className={buttonClasses("primary", "md")}
            data-confirm-withdraw=""
          >
            {busy ? (
              <>
                <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
                {t("sending")}
              </>
            ) : (
              t("yes")
            )}
          </button>
        </div>
      </Modal>
    </>
  );
}
