import type { FieldErrorCode } from "./rules";

/** Ergebnis einer Formular-Aktion – so kommt die Meldung an das richtige Feld. */
export type FormErrorKey =
  | "check"
  | "origin"
  | "credentials"
  | "locked"
  | "refused"
  | "unavailable"
  | "rateLimited"
  | "invitationInvalid"
  | "emailTaken"
  | "tokenInvalid";

export interface FormState {
  status: "idle" | "error" | "success";
  /** Meldung über dem Formular */
  formError?: FormErrorKey;
  /** nur bei `locked`: Minuten bis zum nächsten Versuch */
  minutes?: number;
  /** Meldungen an den Feldern (Name des Feldes → Art des Fehlers) */
  fieldErrors?: Record<string, FieldErrorCode>;
  /** eingegebene Werte, die nach einem Fehler stehen bleiben (nie Passwörter) */
  values?: Record<string, string>;
  /** zählt hoch, damit der Fokus nach jedem Absenden neu gesetzt wird */
  attempt?: number;
}

export const INITIAL_FORM_STATE: FormState = { status: "idle" };
