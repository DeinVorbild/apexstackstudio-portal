/**
 * Regeln für „E-pošta“ – gleich im Browser und auf dem Server. Verbindlich prüft das Control Center.
 */

export const MAIL_PAGE_SIZE = 50;
export const MAIL_MAX_RECIPIENTS = 50;
export const MAIL_SUBJECT_MAX = 500;
export const MAIL_TEXT_MAX = 200_000;
export const MAIL_ATTACHMENTS_MAX = 20;
/** Anhänge zusammen */
export const MAIL_ATTACHMENTS_MAX_BYTES = 25 * 1024 * 1024;

const EMAIL = /^[^\s@<>(),;:"\\]{1,64}@[^\s@<>(),;:"\\]{1,253}\.[^\s@<>(),;:"\\]{2,63}$/;

export function isEmailAddress(value: string): boolean {
  return value.length <= 320 && EMAIL.test(value);
}

/** „ana@x.me, Marko <marko@y.me>; …“ → Adressen. Was keine Adresse ist, kommt in `invalid`. */
export function parseRecipients(input: string): { addresses: string[]; invalid: string[] } {
  const addresses: string[] = [];
  const invalid: string[] = [];
  for (const raw of input.split(/[,;\n]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const angle = /<([^<>]+)>\s*$/.exec(part);
    const address = (angle?.[1] ?? part).trim();
    if (isEmailAddress(address)) {
      if (!addresses.some((a) => a.toLowerCase() === address.toLowerCase())) addresses.push(address);
    } else invalid.push(part);
  }
  return { addresses, invalid };
}

/** Vorsilbe für Antwort/Weiterleitung, ohne sie zu verdoppeln („Re: Re: …“) */
export function prefixedSubject(prefix: "Re" | "Fwd", subject: string): string {
  const clean = subject.trim();
  const pattern = prefix === "Re" ? /^(re|aw|odg)\s*:/i : /^(fwd?|wg|prosl)\s*:/i;
  return pattern.test(clean) ? clean : `${prefix}: ${clean}`;
}
