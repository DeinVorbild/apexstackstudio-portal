import { z } from "zod";
import { EMAIL_MAX, NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, type FieldErrorCode } from "./rules";

/** Prüfung der Eingaben auf dem Server. Die Zahlen dazu stehen in ./rules.ts (auch für den Browser). */

export { EMAIL_MAX, NAME_MAX, PASSWORD_MAX, PASSWORD_MIN };
export type { FieldErrorCode };

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(EMAIL_MAX)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);

export const nameSchema = z.string().trim().min(1).max(NAME_MAX);

export const passwordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

/** Reset-Token des Panels: 32 Byte als base64url */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** Einladungs-Token des Control Centers: Form dort festgelegt, hier nur „sieht aus wie ein Token“ */
export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,200}$/);

export function checkEmail(value: string): FieldErrorCode | null {
  if (!value.trim()) return "required";
  return emailSchema.safeParse(value).success ? null : "email";
}

export function checkName(value: string): FieldErrorCode | null {
  const v = value.trim();
  if (!v) return "required";
  return v.length > NAME_MAX ? "tooLong" : null;
}

export function checkNewPassword(value: string): FieldErrorCode | null {
  if (!value) return "required";
  if (value.length < PASSWORD_MIN) return "tooShort";
  return value.length > PASSWORD_MAX ? "tooLong" : null;
}

export function checkRepeat(password: string, repeat: string): FieldErrorCode | null {
  if (!repeat) return "required";
  return password === repeat ? null : "mismatch";
}
