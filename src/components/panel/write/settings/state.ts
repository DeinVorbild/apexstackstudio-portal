import type { FieldErrorCode } from "@/lib/rules";

/** Ergebnis der Formulare unter „Podešavanja“ (die Server-Aktionen stehen in der Seite daneben). */

export type PasswordFieldError = FieldErrorCode | "wrongCurrent";

export interface PasswordFormState {
  status: "idle" | "error" | "success";
  formError?: "origin" | "check" | "rateLimited" | "unavailable";
  fieldErrors?: Partial<Record<"current" | "password" | "passwordRepeat", PasswordFieldError>>;
  /** zählt hoch – damit Fokus und Felder nach jedem Absenden neu gesetzt werden */
  attempt: number;
}

export const INITIAL_PASSWORD_STATE: PasswordFormState = { status: "idle", attempt: 0 };

export interface NotificationsState {
  status: "idle" | "saved" | "error";
  /** gespeicherter Stand */
  value: boolean;
  attempt: number;
}
