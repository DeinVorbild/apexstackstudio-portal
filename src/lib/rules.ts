/**
 * Eingaberegeln als reine Zahlen und Namen – ohne Prüfbibliothek, damit Bausteine im Browser sie
 * nutzen können, ohne zod mitzuladen. Die Prüfung selbst steht in ./validation.ts (Server).
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;
export const NAME_MAX = 120;
export const EMAIL_MAX = 254;

export type FieldErrorCode = "required" | "email" | "tooShort" | "tooLong" | "mismatch" | "sameAsOld";
