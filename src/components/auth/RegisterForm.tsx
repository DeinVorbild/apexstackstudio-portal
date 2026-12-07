"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { registerAction } from "@/app/actions/auth";
import { PasswordField, TextField } from "@/components/form/Field";
import {
  FormAlert,
  SubmitButton,
  blockWhilePending,
  useFieldError,
  useFocusOnError,
} from "@/components/form/FormParts";
import { rememberScrollTop } from "@/components/ScrollTop";
import { INITIAL_FORM_STATE } from "@/lib/form-state";
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from "@/lib/rules";

export function RegisterForm({ token, email, name }: { token: string; email: string; name: string }) {
  const t = useTranslations("register");
  const [state, action, pending] = useActionState(registerAction, INITIAL_FORM_STATE);
  const fieldError = useFieldError(state);
  const formRef = useFocusOnError(state);

  return (
    <form ref={formRef} action={action} onSubmit={blockWhilePending(pending, rememberScrollTop)} noValidate className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <FormAlert state={state} />
      {/* Die Adresse steht durch die Einladung fest: nur anzeigen. Sie hilft dem Passwort-Manager als Benutzername. */}
      <TextField
        name="email"
        type="email"
        label={t("email")}
        hint={t("emailHint")}
        autoComplete="username"
        readOnly
        value={email}
      />
      <TextField
        name="name"
        type="text"
        label={t("name")}
        autoComplete="name"
        maxLength={NAME_MAX}
        required
        defaultValue={state.values?.name ?? name}
        error={fieldError("name")}
      />
      <PasswordField
        name="password"
        label={t("password")}
        hint={t("passwordHint", { min: PASSWORD_MIN })}
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        maxLength={PASSWORD_MAX}
        required
        error={fieldError("password")}
      />
      <PasswordField
        name="passwordRepeat"
        label={t("repeat")}
        autoComplete="new-password"
        maxLength={PASSWORD_MAX}
        required
        error={fieldError("passwordRepeat")}
      />
      <SubmitButton pending={pending} label={t("submit")} pendingLabel={t("submitting")} />
    </form>
  );
}
