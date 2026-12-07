"use client";

import { useActionState, useEffect, useRef } from "react";
import { MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { forgotAction } from "@/app/actions/auth";
import { TextField } from "@/components/form/Field";
import {
  FormAlert,
  SubmitButton,
  blockWhilePending,
  useFieldError,
  useFocusOnError,
} from "@/components/form/FormParts";
import { INITIAL_FORM_STATE } from "@/lib/form-state";

export function ForgotForm({ minutes }: { minutes: number }) {
  const t = useTranslations("forgot");
  const [state, action, pending] = useActionState(forgotAction, INITIAL_FORM_STATE);
  const fieldError = useFieldError(state);
  const formRef = useFocusOnError(state);
  const doneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "success") doneRef.current?.focus();
  }, [state.status]);

  if (state.status === "success") {
    // Immer dieselbe Antwort – ob es das Konto gibt, verrät die Seite nicht.
    return (
      <div ref={doneRef} tabIndex={-1} role="status" className="rounded-site-tile bg-site-ink-3 p-5">
        <MailCheck aria-hidden="true" className="h-7 w-7 text-site-accent-text" strokeWidth={1.75} />
        <h2 className="mt-3 text-[1.25rem] font-bold leading-tight tracking-[-0.02em]">{t("sent.title")}</h2>
        <p className="mt-2 text-site-body text-site-fg-2">{t("sent.text", { minutes })}</p>
        <p className="mt-2 text-site-small text-site-fg-2">{t("sent.spam")}</p>
      </div>
    );
  }

  return (
    <form ref={formRef} action={action} onSubmit={blockWhilePending(pending)} noValidate className="space-y-5">
      <FormAlert state={state} />
      <TextField
        name="email"
        type="email"
        label={t("email")}
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        defaultValue={state.values?.email ?? ""}
        error={fieldError("email")}
      />
      <SubmitButton pending={pending} label={t("submit")} pendingLabel={t("submitting")} />
    </form>
  );
}
