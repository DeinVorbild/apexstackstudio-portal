import "server-only";
import { hash, verify } from "@node-rs/argon2";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/rules";

/**
 * Passwörter: Argon2id mit den Mindestwerten der OWASP-Empfehlung (19 MiB, 2 Durchläufe, 1 Faden).
 * Der Server hat wenig Arbeitsspeicher; die Werte lassen sich später anheben – alte Hashes bleiben
 * gültig, weil die Parameter im Hash stehen.
 */

export { PASSWORD_MAX, PASSWORD_MIN };

const OPTIONS = {
  algorithm: 2, // Argon2id (const enum Algorithm.Argon2id; als Zahl wegen isolatedModules)
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  if (password.length > PASSWORD_MAX) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;

/**
 * Gleiche Rechenzeit wie eine echte Prüfung, wenn es das Konto nicht gibt. So verrät die
 * Antwortzeit nicht, ob eine E-Mail-Adresse registriert ist.
 */
export async function burnPasswordTime(password: string): Promise<void> {
  dummyHash ??= hashPassword("kein-konto-nur-gleiche-rechenzeit");
  await verifyPassword(await dummyHash, password.slice(0, PASSWORD_MAX));
}
