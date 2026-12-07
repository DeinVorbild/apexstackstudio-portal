"use client";

import { useActionState, useEffect, useRef } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { changePasswordAction } from "@/app/(panel)/podesavanja/actions";
import { PasswordField } from "@/components/form/Field";
import { SubmitButton, blockWhilePending } from "@/components/form/FormParts";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/rules";
import { INITIAL_PASSWORD_STATE, type PasswordFieldError } from "./state";

/** Passwort ändern: aktuelles, neues, neues wiederholt. Geht auch ohne JavaScript. */
export function PasswordForm({ email }: { email: string }) {
  const t = useTranslations("settings.password");
  const fieldText = useTranslations("errors.field");
  const formText = useTranslations("errors.form");
  const [state, action, pending] = useActionState(changePasswordAction, INITIAL_PASSWORD_STATE);
  const form = useRef<HTMLFormElement>(null);
  const success = useRef<HTMLDivElement>(null);

  // Nach dem Absenden: zum ersten Feld mit Fehler, sonst zur Meldung (Fehler oder Erfolg).
  useEffect(() => {
    if (state.status === "idle") return;
    if (state.status === "success") {
      success.current?.focus();
      return;
    }
    const target =
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      form.current?.querySelector<HTMLElement>("[data-form-alert]");
    target?.focus();
  }, [state.status, state.attempt]);

  const error = (field: "current" | "password" | "passwordRepeat"): string | undefined => {
    const code: PasswordFieldError | undefined = state.fieldErrors?.[field];
    if (!code) return undefined;
    return code === "wrongCurrent" ? t("wrongCurrent") : fieldText(code, { min: PASSWORD_MIN });
  };

  return (
    // key: Nach jedem Absenden sind die Passwortfelder wieder leer
    <form
      key={state.attempt}
      ref={form}
      action={action}
      onSubmit={blockWhilePending(pending)}
      noValidate
      className="space-y-5"
    >
      {/* für Passwort-Manager: zu welchem Konto das Passwort gehört */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      {state.status === "success" ? (
        <div ref={success} tabIndex={-1} role="status" data-password-changed="" className="site-alert" data-tone="info">
          <CircleCheck aria-hidden="true" strokeWidth={2} />
          <span>{t("success")}</span>
        </div>
      ) : null}
      {state.status === "error" && state.formError && state.formError !== "check" ? (
        <div role="alert" tabIndex={-1} data-form-alert="" className="site-alert">
          <CircleAlert aria-hidden="true" strokeWidth={2} />
          <span>{formText(state.formError)}</span>
        </div>
      ) : null}
      <PasswordField
        name="current"
        label={t("current")}
        autoComplete="current-password"
        maxLength={PASSWORD_MAX}
        required
        error={error("current")}
      />
      <PasswordField
        name="password"
        label={t("next")}
        hint={t("hint", { min: PASSWORD_MIN })}
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        maxLength={PASSWORD_MAX}
        required
        error={error("password")}
      />
      <PasswordField
        name="passwordRepeat"
        label={t("repeat")}
        autoComplete="new-password"
        maxLength={PASSWORD_MAX}
        required
        error={error("passwordRepeat")}
      />
      <div className="sm:max-w-[280px]">
        <SubmitButton pending={pending} label={t("submit")} pendingLabel={t("submitting")} />
      </div>
    </form>
  );
}
