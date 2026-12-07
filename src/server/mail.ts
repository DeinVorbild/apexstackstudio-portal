import "server-only";
import { panelData } from "./cc/client";
import { mail as mailConfig } from "./env";
import { buildPasswordResetMail, writeToOutbox } from "./mail-file";
import type { Lang } from "@/lib/langs";

/**
 * Versand der Passwort-Mail. Zwei Treiber (MAIL_DRIVER):
 *
 * - `controlCenter` (Betrieb): Das Control Center verschickt die Mail in der Sprache des Benutzers
 *   (POST /users/password-reset-mail mit dem Dienstschlüssel). Das Panel liefert nur die Kennung
 *   des Benutzers und den Link; den Token im Link erzeugt und prüft das Panel.
 * - `file` (Entwicklung, Tests): Das Panel baut die Mail selbst und schreibt sie nach
 *   .data/outbox/. Es geht nichts hinaus.
 *
 * Ohne Angabe: `file` im Beispielmodus (APEX_CC_MOCK=1), sonst `controlCenter`.
 * Einen eigenen SMTP-Versand hat das Panel nicht.
 */

export interface PasswordResetMail {
  /** Kennung des Panel-Benutzers im Control Center */
  ccUserId: string;
  email: string;
  name: string;
  language: Lang;
  /** beginnt mit der Adresse des Panels */
  link: string;
  minutes: number;
}

export function mailDriver(): "file" | "controlCenter" {
  return mailConfig().driver;
}

export async function sendPasswordResetMail(mail: PasswordResetMail): Promise<void> {
  if (mailDriver() === "controlCenter") {
    await panelData().sendPasswordResetMail(mail.ccUserId, mail.link);
    return;
  }
  const built = buildPasswordResetMail({ lang: mail.language, name: mail.name, link: mail.link, minutes: mail.minutes });
  await writeToOutbox({ to: mail.email, ...built });
}
