import "server-only";

/**
 * Protokoll des Servers. Geheimnisse (Dienstschlüssel, Geheimnis zum Verschlüsseln)
 * werden hier angemeldet und in jeder Ausgabe geschwärzt – als zweite Sicherung, falls ein
 * fremder Fehlertext sie doch einmal enthält.
 */

const secrets = new Set<string>();

export function registerSecret(value: string | null | undefined): void {
  if (value && value.length >= 6) secrets.add(value);
}

export function forgetSecret(value: string | null | undefined): void {
  if (value) secrets.delete(value);
}

export function redact(input: string): string {
  let out = input;
  for (const s of secrets) {
    if (out.includes(s)) out = out.split(s).join("[geschwärzt]");
  }
  // Anmelde-Kopfzeilen nie im Klartext
  return out.replace(/(authorization["']?\s*[:=]\s*["']?bearer\s+)[^\s"',}]+/gi, "$1[geschwärzt]");
}

function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function logError(scope: string, err: unknown): void {
  console.error(redact(`[portal] ${scope} – ${describe(err)}`));
}

export function logInfo(scope: string, message: string): void {
  console.info(redact(`[portal] ${scope} – ${message}`));
}
