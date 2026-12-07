"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import type { FormState } from "@/lib/form-state";
import { PASSWORD_MIN } from "@/lib/rules";

/** Meldung über dem Formular (Fehler) – wird vorgelesen, sobald sie erscheint. */
export function FormAlert({ state }: { state: FormState }) {
  const t = useTranslations("errors.form");
  if (state.status !== "error" || !state.formError) return null;
  const message = state.formError === "locked" ? t("locked", { minutes: state.minutes ?? 15 }) : t(state.formError);
  return (
    <div role="alert" tabIndex={-1} data-form-alert="" className="site-alert">
      <CircleAlert aria-hidden="true" strokeWidth={2} />
      <span>{message}</span>
    </div>
  );
}

/** Ruhiger Hinweis (z. B. „Odjava je uspjela.“). */
export function FormNotice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  const Icon = tone === "warn" ? CircleAlert : CircleCheck;
  return (
    <div role="status" className="site-alert" data-tone="info">
      <Icon aria-hidden="true" strokeWidth={2} />
      <span>{children}</span>
    </div>
  );
}

/** Text einer Feldmeldung. */
export function useFieldError(state: FormState): (field: string) => string | undefined {
  const t = useTranslations("errors.field");
  return (field) => {
    const code = state.fieldErrors?.[field];
    return code ? t(code, { min: PASSWORD_MIN }) : undefined;
  };
}

/**
 * Nach einem abgelehnten Absenden springt der Fokus zum ersten Feld mit Fehler – gibt es keins,
 * zur Meldung über dem Formular. So merken es auch Tastatur und Vorleseprogramm sofort.
 */
export function useFocusOnError(state: FormState): RefObject<HTMLFormElement | null> {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status !== "error") return;
    const form = ref.current;
    if (!form) return;
    const target =
      form.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form.querySelector<HTMLElement>("[data-form-alert]");
    target?.focus();
  }, [state.status, state.attempt]);
  return ref;
}

/** Absende-Knopf. Während des Sendens gesperrt und mit eigenem Text. */
export function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <button type="submit" aria-disabled={pending || undefined} className={buttonClasses("primary", "lg", "w-full")}>
      {pending ? (
        <>
          <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
          {pendingLabel}
        </>
      ) : (
        label
      )}
    </button>
  );
}

/** Verhindert doppeltes Absenden, solange eine Aktion läuft. `onSend` läuft bei jedem echten Absenden. */
export function blockWhilePending(pending: boolean, onSend?: () => void) {
  return (event: React.FormEvent) => {
    if (pending) event.preventDefault();
    else onSend?.();
  };
}
