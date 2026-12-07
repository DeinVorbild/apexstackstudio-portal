/**
 * Einziger Fehlertyp der Datenschicht – für beide Adapter (mock, portalV1).
 *
 * Die Meldung ist ein neutraler Kurztext für das Protokoll. Sie enthält NIE einen Schlüssel
 * (cpk_…, cps_…) und übernimmt keine fremden Fehlertexte, nur Status und Code. Was der Kunde
 * liest, entscheidet die Oberfläche anhand von `code`.
 */
export type CcErrorCode =
  /** 401: Schlüssel fehlt, falsch oder Panel-Benutzer gesperrt → Sitzung beenden */
  | "unauthorized"
  /** 404: gibt es nicht für diesen Kunden (auch wenn es einem anderen gehört) */
  | "not_found"
  /** 400 validation_failed / bad_request: Eingabe abgelehnt; `fields` nennt die Felder */
  | "invalid"
  /** 409: Idempotency-Key schon für einen anderen Aufruf benutzt (später auch: Angebot schon angenommen) */
  | "conflict"
  /** 413: Datei größer als 25 MB */
  | "too_large"
  /** 415: Dateityp nicht erlaubt oder passt nicht zum Inhalt */
  | "unsupported_type"
  /** 502 mail_failed: Passwort-Mail konnte nicht gesendet werden */
  | "mail_failed"
  /** 502 mail_unavailable: Mailserver des Kunden nicht erreichbar oder Anmeldung dort abgelehnt (E-pošta) */
  | "mail_unavailable"
  /** 429 too_many_requests: Grenze erreicht (`retryAfterSeconds`) */
  | "rate_limited"
  /** 5xx, nicht erreichbar oder Panel falsch eingerichtet */
  | "unavailable"
  /** keine Antwort innerhalb des Zeitlimits */
  | "timeout"
  /** Antwort passt nicht zum erwarteten Aufbau */
  | "bad_response"
  /** diesen Teil hat das Control Center noch nicht gebaut */
  | "not_available";

/**
 * Erkennungszeichen statt `instanceof`: Next lädt Server-Module je nach Zusammenhang (Seite,
 * Server-Aktion, Route-Handler) mehrfach. Ein Fehler aus dem einen Zusammenhang wäre im anderen
 * kein „instanceof CcError“ mehr – das Zeichen gilt im ganzen Prozess.
 */
const BRAND = Symbol.for("apexstack.portal.CcError");

export class CcError extends Error {
  readonly [BRAND] = true;
  readonly code: CcErrorCode;
  readonly status: number | undefined;
  readonly fields: Record<string, string> | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: CcErrorCode,
    options: { status?: number; fields?: Record<string, string>; retryAfterSeconds?: number; detail?: string } = {},
  ) {
    super(["Control Center", options.status, code, options.detail].filter(Boolean).join(" "));
    this.name = "CcError";
    this.code = code;
    this.status = options.status;
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  /** Vorübergehende Störung → neutrale Meldung „später noch einmal versuchen“. */
  get temporary(): boolean {
    return (
      this.code === "rate_limited" ||
      this.code === "unavailable" ||
      this.code === "timeout" ||
      this.code === "bad_response" ||
      this.code === "mail_failed" ||
      this.code === "mail_unavailable" ||
      this.code === "not_available"
    );
  }
}

export function isCcError(err: unknown): err is CcError {
  return typeof err === "object" && err !== null && (err as Record<symbol, unknown>)[BRAND] === true;
}
