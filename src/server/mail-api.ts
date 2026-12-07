import "server-only";
import type { BoundPanelData } from "./cc/client";
import type { ActiveSession } from "./session";
import { panelWithFeature } from "./api-write";

/**
 * Gemeinsames der Route-Handler unter /api/mail und /okvir/posta (E-pošta).
 *
 * Postfach, Ordner und Nachricht kommen aus der Adresse. Hier wird nur die Form geprüft – ob das
 * Postfach diesem Kunden gehört, entscheidet das Control Center anhand des Kundenschlüssels (fremd → 404).
 */

const MAILBOX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isMailboxId(value: unknown): value is string {
  return typeof value === "string" && MAILBOX_ID.test(value);
}

/** Ordnerpfad eines Postfachs, z. B. „INBOX“ oder „INBOX.Sent“ */
export function isMailFolder(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 500 && !/[\u0000-\u001f\u007f]/.test(value);
}

export function parseUid(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value)) return null;
  const n = Number(value);
  return n >= 1 && Number.isSafeInteger(n) ? n : null;
}

export function parseUids(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 500) return null;
  const out: number[] = [];
  for (const v of value) {
    if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) return null;
    out.push(v);
  }
  return [...new Set(out)];
}

/** Datenschicht nur, wenn es „E-pošta“ für diesen Kunden gibt – sonst `null` (Handler: 404). */
export function mailPanel(session: ActiveSession): Promise<BoundPanelData | null> {
  return panelWithFeature(session, (f) => f.mail === true);
}
