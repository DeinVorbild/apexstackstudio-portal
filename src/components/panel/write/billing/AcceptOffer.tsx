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
 * „Prihvati ponudu“ mit Rückfrage. Nach der Annahme lädt die Liste neu; war das Angebot schon
 * beantwortet (409), lädt sie ebenfalls neu und eine Zeile erklärt es. Die Rechnung entsteht erst,
 * wenn ApexStack sie bestätigt hat – der Hinweis sagt, dass sie dann ins Profil kommt. Nennt die
 * Antwort doch schon eine Rechnung (im Control Center „automatisch“ eingestellt), sagt er, wo sie liegt.
 * Steht auf „Ponude i računi“ und in der Karte einer Anfrage unter „Dodaci“.
 *
 * Geschenk („Poklon“, `gift`): Der Knopf heißt „Prihvati poklon“, die Rückfrage nennt keinen Betrag,
 * und der Hinweis verspricht keine Rechnung – es kommt nie eine.
 */
export function AcceptOffer({ number, amount, gift = false }: { number: string; amount: string; gift?: boolean }) {
  const t = useTranslations("billing.offer");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  // Abbrechen (Knopf, Escape, Klick daneben): schließen, und der Fokus kehrt zum Knopf zurück – auch
  // in Safari, wo ein angeklickter Knopf den Fokus gar nicht erst bekommt.
  const dismiss = () => {
    if (running.current) return;
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  const accept = async () => {
    if (running.current) return; // ein zweiter Klick löst nichts mehr aus
    running.current = true;
    setBusy(true);
    setError(null);
    const result = await apiCall<{ status: string; invoiceNumber?: string | null }>(
      `/api/offers/${encodeURIComponent(number)}/accept`,
      { method: "POST" },
    );
    running.current = false;
    setBusy(false);
    if (result.ok) {
      setOpen(false);
      const invoice = typeof result.data?.invoiceNumber === "string" ? result.data.invoiceNumber : "";
      notice({
        tone: "success",
        text: gift ? t("doneGift", { number }) : invoice ? t("doneInvoice", { number, invoice }) : t("done", { number }),
      });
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
        className={buttonClasses("primary", "md")}
        data-accept-offer={number}
      >
        {t(gift ? "acceptGift" : "accept")}
      </button>
      <Modal open={open} onDismiss={dismiss} title={t(gift ? "confirmGift.title" : "confirm.title")} busy={busy}>
        <p className="mt-3 text-site-body text-site-fg-2">
          {gift ? t("confirmGift.text", { number }) : t("confirm.text", { number, amount })}
        </p>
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
            className={buttonClasses("secondary", "md")}
          >
            {common("cancel")}
          </button>
          <button
            type="button"
            onClick={() => void accept()}
            aria-disabled={busy || undefined}
            className={buttonClasses("primary", "md")}
            data-confirm-accept=""
          >
            {busy ? (
              <>
                <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
                {t("confirm.sending")}
              </>
            ) : (
              t("confirm.yes")
            )}
          </button>
        </div>
      </Modal>
    </>
  );
}
