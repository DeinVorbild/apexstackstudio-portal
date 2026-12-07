"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { resetAction } from "@/app/actions/auth";
import { PasswordField } from "@/components/form/Field";
import {
  FormAlert,
  SubmitButton,
  blockWhilePending,
  useFieldError,
  useFocusOnError,
} from "@/components/form/FormParts";
import { INITIAL_FORM_STATE } from "@/lib/form-state";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/rules";

export function ResetForm({ token }: { token: string }) {
  const t = useTranslations("reset");
  const [state, action, pending] = useActionState(resetAction, INITIAL_FORM_STATE);
  const fieldError = useFieldError(state);
  const formRef = useFocusOnError(state);

  return (
    <form ref={formRef} action={action} onSubmit={blockWhilePending(pending)} noValidate className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <FormAlert state={state} />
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
