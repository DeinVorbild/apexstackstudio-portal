"use server";

import { redirect } from "next/navigation";
import type { NotificationsState, PasswordFieldError, PasswordFormState } from "@/components/panel/write/settings/state";
import { checkNewPassword, checkRepeat } from "@/lib/validation";
import { changePassword, logoutEverywhere } from "@/server/auth";
import { isCcError, panelFor } from "@/server/cc/client";
import { logError } from "@/server/log";
import { allow } from "@/server/ratelimit";
import { clearSessionCookie, getSession, getSessionUser, sameOrigin } from "@/server/request";

/**
 * Server-Aktionen der Seite „Podešavanja“. Wie bei der Anmeldung: zuerst die Herkunft, dann die
 * Eingaben, erst danach die eigentliche Arbeit. Wer handelt, ergibt sich allein aus der Sitzung.
 */

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Passwort ändern: altes + neues zweimal. Danach sind alle anderen Sitzungen beendet; diese bleibt. */
export async function changePasswordAction(prev: PasswordFormState, form: FormData): Promise<PasswordFormState> {
  const attempt = prev.attempt + 1;
  const session = await getSession();
  if (!session) redirect("/prijava?stanje=sesija");
  if (!(await sameOrigin())) return { status: "error", formError: "origin", attempt };

  const current = text(form, "current");
  const next = text(form, "password");
  const repeat = text(form, "passwordRepeat");

  const fieldErrors: NonNullable<PasswordFormState["fieldErrors"]> = {};
  if (!current) fieldErrors.current = "required";
  const nextError: PasswordFieldError | null = checkNewPassword(next) ?? (current && current === next ? "sameAsOld" : null);
  if (nextError) fieldErrors.password = nextError;
  const repeatError = checkRepeat(next, repeat);
  if (repeatError) fieldErrors.passwordRepeat = repeatError;
  if (Object.keys(fieldErrors).length > 0) return { status: "error", formError: "check", fieldErrors, attempt };

  // Bremse gegen Ausprobieren des aktuellen Passworts mit einer fremden Sitzung
  if (!allow(`pwchange:${session.user.id}`, 10, 15 * 60_000)) return { status: "error", formError: "rateLimited", attempt };

  const result = await changePassword({
    userId: session.user.id,
    current,
    next,
    keepTokenHash: session.tokenHash,
  });
  if (!result.ok) {
    if (result.reason === "wrong_current") {
      return { status: "error", formError: "check", fieldErrors: { current: "wrongCurrent" }, attempt };
    }
    return {
      status: "error",
      formError: "check",
      fieldErrors: { password: result.reason === "same" ? "sameAsOld" : "tooShort" },
      attempt,
    };
  }
  return { status: "success", attempt };
}

/** E-Mail-Mitteilungen an/aus – gespeichert wird im Control Center (PATCH /me/preferences). */
export async function setNotificationsAction(prev: NotificationsState, form: FormData): Promise<NotificationsState> {
  const attempt = prev.attempt + 1;
  const user = await getSessionUser();
  if (!user) redirect("/prijava?stanje=sesija");
  if (!(await sameOrigin())) return { status: "error", value: prev.value, attempt };

  const wanted = text(form, "enabled");
  if (wanted !== "1" && wanted !== "0") return { status: "error", value: prev.value, attempt };

  try {
    const saved = await panelFor(user).updatePreferences({ emailNotifications: wanted === "1" });
    return { status: "saved", value: saved.emailNotifications, attempt };
  } catch (err) {
    if (isCcError(err) && err.code === "unauthorized") redirect("/prijava?stanje=iskljucen");
    if (!isCcError(err)) logError("einstellungen", err);
    return { status: "error", value: prev.value, attempt };
  }
}

/** „Überall abmelden“: beendet alle Sitzungen des Kontos, auch diese. */
export async function logoutEverywhereAction(): Promise<void> {
  if (!(await sameOrigin())) redirect("/podesavanja");
  const user = await getSessionUser();
  await clearSessionCookie();
  if (user) logoutEverywhere(user.id);
  redirect("/prijava?stanje=odjava");
}
