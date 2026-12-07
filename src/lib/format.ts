/** Anzeige-Hilfen. Zeitpunkte zeigt das Panel immer in der Zeit von Montenegro. */

export const PANEL_TIME_ZONE = "Europe/Podgorica";

/** Ein Tag `JJJJ-MM-TT` als Datum zur Mittagszeit (UTC) – so verrutscht er in keiner Zeitzone. */
export function dayToDate(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function timestampToDate(timestamp: string): Date | null {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 0–100, sonst null (null wird nie als 0 gezeigt). */
export function percentOrNull(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** Vorname für die Begrüßung. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
