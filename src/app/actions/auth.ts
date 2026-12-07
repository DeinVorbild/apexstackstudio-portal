"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  changeLanguage,
  login,
  logout,
  register,
  requestPasswordReset,
  resetPassword,
} from "@/server/auth";
import {
  clearSessionCookie,
  getSessionUser,
  requestMeta,
  resolveLang,
  sameOrigin,
  setLangCookie,
  setSessionCookie,
} from "@/server/request";
import type { FormState } from "@/lib/form-state";
import { isLang } from "@/lib/langs";
import {
  checkEmail,
  checkName,
  checkNewPassword,
  checkRepeat,
  type FieldErrorCode,
} from "@/lib/validation";

/**
 * Server-Aktionen der Anmeldung. Jede prüft zuerst die Herkunft des Aufrufs, dann die Eingaben,
 * und ruft erst danach src/server/auth.ts. Die Formulare funktionieren auch ohne JavaScript.
 */

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function failed(
  prev: FormState,
  patch: Pick<FormState, "formError" | "fieldErrors" | "values" | "minutes">,
): FormState {
  return { status: "error", attempt: (prev.attempt ?? 0) + 1, ...patch };
}

function collect(checks: Record<string, FieldErrorCode | null>): Record<string, FieldErrorCode> | null {
  const errors: Record<string, FieldErrorCode> = {};
  for (const [field, code] of Object.entries(checks)) if (code) errors[field] = code;
  return Object.keys(errors).length ? errors : null;
}

export async function loginAction(prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").trim();
  const password = text(form, "password");
  const values = { email };
  if (!(await sameOrigin())) return failed(prev, { formError: "origin", values });

  const fieldErrors = collect({ email: checkEmail(email), password: password ? null : "required" });
  if (fieldErrors) return failed(prev, { formError: "check", fieldErrors, values });

  const result = await login({ email, password }, await requestMeta());
  if (!result.ok) {
    if (result.reason === "locked") {
      return failed(prev, { formError: "locked", minutes: Math.ceil(result.retryAfterSeconds / 60), values });
    }
    return failed(prev, { formError: result.reason === "refused" ? "refused" : "credentials", values });
  }
  await setSessionCookie(result.token);
  await setLangCookie(result.user.language);
  redirect("/");
}

export async function registerAction(prev: FormState, form: FormData): Promise<FormState> {
  const token = text(form, "token");
  const name = text(form, "name").trim();
  const password = text(form, "password");
  const repeat = text(form, "passwordRepeat");
  const values = { name };
  if (!(await sameOrigin())) return failed(prev, { formError: "origin", values });

  const fieldErrors = collect({
    name: checkName(name),
    password: checkNewPassword(password),
    passwordRepeat: checkRepeat(password, repeat),
  });
  if (fieldErrors) return failed(prev, { formError: "check", fieldErrors, values });

  const language = await resolveLang();
  const result = await register({ token, name, password, language }, await requestMeta());
  // Link schon eingelöst oder Konto gibt es schon: Die Registrierungsseite zeigt dafür eine eigene Seite.
  if (!result.ok && (result.reason === "invitation_used" || result.reason === "email_taken")) {
    redirect(`/registracija?t=${encodeURIComponent(token)}`);
  }
  if (!result.ok) {
    const formError =
      result.reason === "invitation_invalid"
        ? "invitationInvalid"
        : result.reason === "email_taken"
          ? "emailTaken"
          : result.reason === "rate_limited"
            ? "rateLimited"
            : result.reason === "input"
              ? "check"
              : "unavailable";
    return failed(prev, { formError, values });
  }
  await setSessionCookie(result.token);
  await setLangCookie(result.user.language);
  redirect("/");
}

export async function forgotAction(prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").trim();
  const values = { email };
  if (!(await sameOrigin())) return failed(prev, { formError: "origin", values });

  const fieldErrors = collect({ email: checkEmail(email) });
  if (fieldErrors) return failed(prev, { formError: "check", fieldErrors, values });

  const result = await requestPasswordReset({ email }, await requestMeta());
  if (!result.ok) return failed(prev, { formError: "rateLimited", values });
  // Immer dieselbe Antwort – ob es das Konto gibt, verrät die Seite nicht.
  return { status: "success" };
}

export async function resetAction(prev: FormState, form: FormData): Promise<FormState> {
  const token = text(form, "token");
  const password = text(form, "password");
  const repeat = text(form, "passwordRepeat");
  if (!(await sameOrigin())) return failed(prev, { formError: "origin" });

  const fieldErrors = collect({
    password: checkNewPassword(password),
    passwordRepeat: checkRepeat(password, repeat),
  });
  if (fieldErrors) return failed(prev, { formError: "check", fieldErrors });

  const result = await resetPassword({ token, password }, await requestMeta());
  if (!result.ok) {
    return failed(prev, {
      formError: result.reason === "rate_limited" ? "rateLimited" : result.reason === "input" ? "check" : "tokenInvalid",
    });
  }
  // Das alte Sitzungs-Cookie ist jetzt wertlos (alle Sitzungen beendet) – gleich entfernen.
  await clearSessionCookie();
  redirect("/prijava?stanje=lozinka");
}

export async function logoutAction(): Promise<void> {
  if (!(await sameOrigin())) redirect("/");
  const user = await getSessionUser();
  const token = await clearSessionCookie();
  logout(token, user?.id);
  redirect("/prijava?stanje=odjava");
}

/** Nur Adressen innerhalb des Panels – nie eine fremde Seite. */
function localPath(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return "/";
  }
  return value.slice(0, 500);
}

/** Zurück auf die Seite, von der das Formular kam – nur wenn sie zum Panel gehört. */
async function backPath(): Promise<string> {
  const h = await headers();
  const referer = h.get("referer");
  if (!referer) return "/";
  try {
    const url = new URL(referer);
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (!host || url.host.toLowerCase() !== host.toLowerCase()) return "/";
    return localPath(url.pathname + url.search);
  } catch {
    return "/";
  }
}

export async function setLanguageAction(form: FormData): Promise<void> {
  const lang = text(form, "lang");
  const back = await backPath();
  if (!(await sameOrigin()) || !isLang(lang)) redirect(back);
  const user = await getSessionUser();
  if (user) await changeLanguage(user.id, lang);
  await setLangCookie(lang);
  redirect(back);
}
