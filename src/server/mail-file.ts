import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import me from "@/messages/me.json";
import type { Lang } from "@/lib/langs";
import { mail as mailConfig } from "./env";

/**
 * Passwort-Mail für die Entwicklung: Text in me/en/de bauen und in den Postausgang schreiben
 * (.data/outbox/) – als .eml (Text, zum Lesen und Anklicken) und als .html (so sähe sie im
 * Postfach aus). Es geht nichts hinaus.
 *
 * Im Betrieb verschickt das Control Center die Mail (src/server/mail.ts, Treiber „controlCenter“).
 * Absender ist immer „ApexStackStudio“, unterschrieben wird mit „Leo“ (kein Nachname).
 */

export const MAIL_SENDER_NAME = "ApexStackStudio";

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const TEXTS: Record<Lang, typeof me.mail> = { me: me.mail, en: en.mail, de: de.mail };

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPasswordResetMail(input: {
  lang: Lang;
  name: string;
  link: string;
  minutes: number;
}): Omit<OutgoingMail, "to"> {
  const t = TEXTS[input.lang].reset;
  const values = { name: input.name, minutes: input.minutes };
  const greeting = fill(t.greeting, values);
  const intro = fill(t.intro, values);
  const validity = fill(t.validity, values);

  const text = [
    greeting,
    "",
    intro,
    "",
    `${t.action}:`,
    input.link,
    "",
    validity,
    t.ignore,
    "",
    t.closing,
    t.signature,
    MAIL_SENDER_NAME,
  ].join("\n");

  const p = 'style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#15120f"';
  const small = 'style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#57514a"';
  const html = `<!doctype html>
<html lang="${input.lang === "me" ? "sr-Latn-ME" : input.lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(t.subject)}</title></head>
<body style="margin:0;padding:24px 16px;background:#faf8f4;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:32px 28px;background:#ffffff;border-radius:20px;border:1px solid #e9e4dc">
<p style="margin:0 0 24px;font-size:17px;font-weight:700;color:#15120f">${MAIL_SENDER_NAME}</p>
<p ${p}>${escapeHtml(greeting)}</p>
<p ${p}>${escapeHtml(intro)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:13px 24px;border-radius:999px;background:#ff5a1f;color:#15120f;font-size:16px;font-weight:600;text-decoration:none">${escapeHtml(t.action)}</a></p>
<p ${small}>${escapeHtml(validity)}</p>
<p ${small}>${escapeHtml(t.ignore)}</p>
<p style="margin:24px 0 0;font-size:16px;line-height:1.5;color:#15120f">${escapeHtml(t.closing)}<br>${escapeHtml(t.signature)}<br>${MAIL_SENDER_NAME}</p>
</div>
</body>
</html>
`;

  return { subject: t.subject, text, html };
}

function encodeHeader(value: string): string {
  // Kopfzeilen dürfen nur ASCII enthalten; alles andere als „encoded-word“ (UTF-8, Base64)
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function safeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/** Schreibt eine Mail in den Postausgang und liefert den Pfad der .eml-Datei. */
export async function writeToOutbox(mail: OutgoingMail): Promise<string> {
  const config = mailConfig();
  await fs.mkdir(config.outboxDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.join(config.outboxDir, `${stamp}-${randomBytes(4).toString("hex")}`);
  const eml = [
    `From: ${MAIL_SENDER_NAME} <${safeHeader(config.fromAddress)}>`,
    `To: <${safeHeader(mail.to)}>`,
    `Subject: ${encodeHeader(safeHeader(mail.subject))}`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    mail.text,
    "",
  ].join("\r\n");
  await fs.writeFile(`${base}.eml`, eml, "utf8");
  await fs.writeFile(`${base}.html`, mail.html, "utf8");
  return `${base}.eml`;
}
