import type { getTranslations } from "next-intl/server";
import { durationParts } from "./dates";

export type CommonT = Awaited<ReturnType<typeof getTranslations<"readCommon">>>;

/** Dauer in Worten: „7 min“, „3 h 36 min“, „2 dana 4 h“ – die Wörter kommen aus den Texten. */
export function durationText(t: CommonT, minutes: number): string {
  const p = durationParts(minutes);
  if (p.days > 0) return p.hours > 0 ? t("duration.daysHours", { d: p.days, h: p.hours }) : t("duration.days", { d: p.days });
  if (p.hours > 0) return p.minutes > 0 ? t("duration.hoursMinutes", { h: p.hours, m: p.minutes }) : t("duration.hours", { h: p.hours });
  if (p.minutes > 0) return t("duration.minutes", { m: p.minutes });
  return t("duration.underMinute");
}

/** „za 5 dana“ / „danas“ / „prije 3 dana“ für Resttage */
export function daysText(t: CommonT, days: number): string {
  if (days === 0) return t("days.today");
  return days > 0 ? t("days.in", { days }) : t("days.ago", { days: -days });
}
