"use client";

import { useActionState } from "react";
import { Link } from "@/components/Link";
import { useTranslations } from "next-intl";
import { loginAction } from "@/app/actions/auth";
import { PasswordField, TextField } from "@/components/form/Field";
import {
  FormAlert,
  FormNotice,
  SubmitButton,
  blockWhilePending,
  useFieldError,
  useFocusOnError,
} from "@/components/form/FormParts";
import { rememberScrollTop } from "@/components/ScrollTop";
import { INITIAL_FORM_STATE } from "@/lib/form-state";

export type LoginNotice = "loggedOut" | "passwordChanged" | "accessOff" | "sessionEnded";

export function LoginForm({ notice }: { notice: LoginNotice | null }) {
  const t = useTranslations("login");
  const [state, action, pending] = useActionState(loginAction, INITIAL_FORM_STATE);
  const fieldError = useFieldError(state);
  const formRef = useFocusOnError(state);

  return (
    <form ref={formRef} action={action} onSubmit={blockWhilePending(pending, rememberScrollTop)} noValidate className="space-y-5">
      {notice && state.status === "idle" ? (
        <FormNotice tone={notice === "accessOff" ? "warn" : "info"}>{t(`notice.${notice}`)}</FormNotice>
      ) : null}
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
      <div>
        <PasswordField
          name="password"
          label={t("password")}
          autoComplete="current-password"
          required
          error={fieldError("password")}
        />
        <p className="mt-3 text-right">
          <Link href="/lozinka/zaboravljena" className="site-prose-link text-site-small">
            {t("forgot")}
          </Link>
        </p>
      </div>
      <SubmitButton pending={pending} label={t("submit")} pendingLabel={t("submitting")} />
    </form>
  );
}
