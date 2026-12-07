import { describe, expect, it } from "vitest";
import {
  compare,
  formatChange,
  formatMoney,
  formatMs,
  formatNumber,
  formatPercent,
  formatUptime,
  uptimeValue,
} from "@/components/charts/number";
import {
  dateOf,
  dateTime,
  dateTimeShort,
  dayFull,
  dayShort,
  dayWithWeekday,
  daysBetween,
  durationParts,
  localDay,
  localParts,
  minutesBetween,
  monthName,
  monthTitle,
  parseDay,
  timeOf,
  today,
  weekdayLong,
  weekdayShort,
} from "@/components/panel/read/dates";
import { countryName } from "@/components/panel/read/geo";

/** Zahlen und Datum in den drei Sprachen des Panels: me (ijekavisch, Latinica), en, de. */

const NBSP = " ";

describe("Zahlen je Sprache", () => {
  it("Tausender und Dezimalzeichen: me und de mit Punkt und Komma, en umgekehrt", () => {
    expect(formatNumber(1284, "me")).toBe("1.284");
    expect(formatNumber(1284, "de")).toBe("1.284");
    expect(formatNumber(1284, "en")).toBe("1,284");
    expect(formatNumber(1234567, "me")).toBe("1.234.567");
    expect(formatNumber(1234567, "en")).toBe("1,234,567");
    expect(formatNumber(4.8, "me", 1)).toBe("4,8");
    expect(formatNumber(4.8, "de", 1)).toBe("4,8");
    expect(formatNumber(4.8, "en", 1)).toBe("4.8");
    expect(formatNumber(999, "de")).toBe("999");
    expect(formatNumber(0, "me")).toBe("0");
  });

  it("rundet auf die gewünschten Stellen, negatives Vorzeichen als echtes Minus, nie „−0“", () => {
    expect(formatNumber(2.449, "en", 1)).toBe("2.4");
    expect(formatNumber(2.45, "en", 0)).toBe("2");
    expect(formatNumber(-12, "de")).toBe("−12");
    expect(formatNumber(-0.04, "de", 1)).toBe("0,0");
    expect(formatNumber(Number.NaN, "me")).toBe("–");
    expect(formatNumber(Number.POSITIVE_INFINITY, "me")).toBe("–");
  });

  it("Prozent: me und de mit geschütztem Leerzeichen, en ohne", () => {
    expect(formatPercent(12, "me")).toBe(`12${NBSP}%`);
    expect(formatPercent(12, "de")).toBe(`12${NBSP}%`);
    expect(formatPercent(12, "en")).toBe("12%");
    expect(formatPercent(99.5, "de", 1)).toBe(`99,5${NBSP}%`);
  });

  it("Erreichbarkeit: zwei Stellen, immer abgerundet – 99,996 % wird nie zu 100 %", () => {
    expect(formatUptime(99.984, "me")).toBe(`99,98${NBSP}%`);
    expect(formatUptime(99.996, "de")).toBe(`99,99${NBSP}%`);
    expect(formatUptime(99.9999, "en")).toBe("99.99%");
    expect(formatUptime(100, "me")).toBe(`100${NBSP}%`);
    expect(formatUptime(98.2, "en")).toBe("98.20%");
    expect(uptimeValue(100)).toEqual({ value: 100, decimals: 0 });
    expect(uptimeValue(99.999)).toEqual({ value: 99.99, decimals: 2 });
    expect(uptimeValue(-3)).toEqual({ value: 0, decimals: 2 });
  });

  it("Geld aus Cent: me und de „484,00 €“, en „€484.00“; andere Währungen mit Kürzel", () => {
    expect(formatMoney(48_400, "EUR", "me")).toBe(`484,00${NBSP}€`);
    expect(formatMoney(48_400, "EUR", "de")).toBe(`484,00${NBSP}€`);
    expect(formatMoney(48_400, "EUR", "en")).toBe("€484.00");
    expect(formatMoney(1_234_567, "eur", "de")).toBe(`12.345,67${NBSP}€`);
    expect(formatMoney(1_234_567, "EUR", "en")).toBe("€12,345.67");
    expect(formatMoney(5_000, "USD", "me")).toBe(`50,00${NBSP}USD`);
    expect(formatMoney(5_000, "USD", "en")).toBe(`USD${NBSP}50.00`);
    expect(formatMoney(0, "EUR", "de")).toBe(`0,00${NBSP}€`);
  });

  it("Antwort- und Ladezeit: unter einer Sekunde in ms, darüber in Sekunden", () => {
    expect(formatMs(182, "me")).toBe(`182${NBSP}ms`);
    expect(formatMs(999.6, "en")).toBe(`1,000${NBSP}ms`);
    expect(formatMs(1340, "de")).toBe(`1,3${NBSP}s`);
    expect(formatMs(1340, "en")).toBe(`1.3${NBSP}s`);
  });

  it("Vergleich mit dem Zeitraum davor: mehr, weniger, gleich, neu, nichts", () => {
    expect(compare(112, 100)).toEqual({ trend: "up", percent: 12, diff: 12 });
    expect(compare(88, 100)).toEqual({ trend: "down", percent: 12, diff: -12 });
    expect(compare(1002, 1000)).toEqual({ trend: "flat", percent: 0, diff: 2 });
    // vorher 0: ein Prozentwert wäre unendlich – es gibt keinen
    expect(compare(5, 0)).toEqual({ trend: "new", percent: null, diff: 5 });
    expect(compare(0, 0)).toEqual({ trend: "none", percent: null, diff: 0 });
    expect(formatChange("up", 12, "me")).toBe(`+12${NBSP}%`);
    expect(formatChange("down", 12, "en")).toBe("−12%");
    expect(formatChange("flat", 0, "de")).toBe(`0${NBSP}%`);
    expect(formatChange("new", null, "de")).toBeNull();
  });
});

describe("Datum je Sprache", () => {
  it("Tag kurz, mit Jahr und mit Wochentag", () => {
    expect(dayShort("2026-11-04", "me")).toBe("4. nov");
    expect(dayShort("2026-11-04", "en")).toBe("4 Nov");
    expect(dayShort("2026-11-04", "de")).toBe("4. Nov.");
    expect(dayFull("2026-11-04", "me")).toBe("4. nov 2026.");
    expect(dayFull("2026-11-04", "en")).toBe("4 Nov 2026");
    expect(dayFull("2026-11-04", "de")).toBe("4. Nov. 2026");
    expect(dayWithWeekday("2026-11-04", "me")).toBe("sri, 4. nov");
    expect(dayWithWeekday("2026-11-04", "en")).toBe("Wed, 4 Nov");
    expect(dayWithWeekday("2026-11-04", "de")).toBe("Mi., 4. Nov.");
  });

  it("me ist ijekavisch: srijeda / sri, nie sreda / sre", () => {
    expect(weekdayShort("2026-11-04", "me")).toBe("sri");
    expect(weekdayLong("2026-11-04", "me")).toBe("srijeda");
    expect(weekdayLong("2026-11-01", "me")).toBe("nedjelja");
    expect(weekdayLong("2026-11-02", "me")).toBe("ponedjeljak");
    const week = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"];
    expect(week.map((d) => weekdayShort(d, "me"))).toEqual(["ned", "pon", "uto", "sri", "čet", "pet", "sub"]);
    expect(week.map((d) => weekdayShort(d, "de"))).toEqual(["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"]);
    expect(week.map((d) => weekdayShort(d, "en"))).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  });

  it("alle zwölf Monate, kurz", () => {
    const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-15`);
    expect(months.map((d) => dayShort(d, "me").split(" ")[1])).toEqual(["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"]);
    expect(months.map((d) => dayShort(d, "en").split(" ")[1])).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(months.map((d) => dayShort(d, "de").split(" ")[1])).toEqual(["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."]);
  });

  it("Monat als Überschrift", () => {
    expect(monthTitle("2026-10", "me")).toBe("Oktobar 2026.");
    expect(monthTitle("2026-10", "en")).toBe("October 2026");
    expect(monthTitle("2026-10", "de")).toBe("Oktober 2026");
    expect(monthTitle("2026-03", "me")).toBe("Mart 2026.");
    expect(monthName("2026-08", "me")).toBe("Avgust");
    expect(monthName("2026-03", "de")).toBe("März");
    // Ungültiges bleibt, wie es ist – nie ein erfundenes Datum
    expect(monthTitle("2026-13", "de")).toBe("2026-13");
    expect(monthTitle("oktober", "de")).toBe("oktober");
  });

  it("Zeitpunkte erscheinen in der Zeit von Montenegro – im Winter +1, im Sommer +2", () => {
    expect(timeOf("2026-11-15T13:32:00.000Z")).toBe("14:32");
    expect(timeOf("2026-07-15T13:32:00.000Z")).toBe("15:32");
    expect(dateTime("2026-11-04T13:32:00.000Z", "me")).toBe("4. nov 2026. u 14:32");
    expect(dateTime("2026-11-04T13:32:00.000Z", "en")).toBe("4 Nov 2026, 14:32");
    expect(dateTime("2026-11-04T13:32:00.000Z", "de")).toBe("4. Nov. 2026, 14:32");
    expect(dateTimeShort("2026-11-04T13:32:00.000Z", "me")).toBe("4. nov u 14:32");
    expect(dateTimeShort("2026-11-04T13:32:00.000Z", "de")).toBe("4. Nov., 14:32");
    expect(dateOf("2026-11-04T13:32:00.000Z", "en")).toBe("4 Nov 2026");
  });

  it("kurz vor Mitternacht UTC ist in Montenegro schon der nächste Tag", () => {
    expect(localDay("2026-11-14T23:30:00.000Z")).toBe("2026-11-15");
    expect(timeOf("2026-11-14T23:30:00.000Z")).toBe("00:30");
    expect(localDay("2026-12-31T23:59:59.000Z")).toBe("2027-01-01");
    expect(today(Date.parse("2026-11-14T22:59:00.000Z"))).toBe("2026-11-14");
    expect(today(Date.parse("2026-11-14T23:00:00.000Z"))).toBe("2026-11-15");
    expect(localParts("2026-03-29T00:30:00.000Z")).toMatchObject({ hour: 1, minute: 30, iso: "2026-03-29" });
    // nach der Umstellung auf Sommerzeit (29.03.2026, 01:00 UTC)
    expect(localParts("2026-03-29T01:30:00.000Z")).toMatchObject({ hour: 3, minute: 30 });
  });

  it("Ungültiges wird nicht umgedeutet", () => {
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("2026-2-3")).toBeNull();
    expect(parseDay("heute")).toBeNull();
    expect(parseDay("2028-02-29")).toMatchObject({ year: 2028, month: 2, day: 29 });
    expect(dayShort("kaputt", "me")).toBe("kaputt");
    expect(weekdayShort("kaputt", "me")).toBe("");
    expect(timeOf("kein Datum")).toBe("");
    expect(dateTime("kein Datum", "de")).toBe("");
    expect(localDay("kein Datum")).toBeNull();
  });

  it("Rechnen mit Tagen und Minuten", () => {
    expect(daysBetween("2026-11-15", "2026-11-20")).toBe(5);
    expect(daysBetween("2026-11-15", "2026-11-13")).toBe(-2);
    expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2);
    expect(daysBetween("2026-11-15", "kaputt")).toBeNull();
    expect(minutesBetween("2026-11-15T02:14:00Z", "2026-11-15T02:21:00Z")).toBe(7);
    expect(minutesBetween("2026-11-15T02:21:00Z", "2026-11-15T02:14:00Z")).toBe(0);
    expect(minutesBetween("x", "2026-11-15T02:14:00Z")).toBeNull();
    expect(durationParts(7)).toEqual({ days: 0, hours: 0, minutes: 7 });
    expect(durationParts(216)).toEqual({ days: 0, hours: 3, minutes: 36 });
    expect(durationParts(3 * 1440 + 125)).toEqual({ days: 3, hours: 2, minutes: 5 });
    expect(durationParts(-5)).toEqual({ days: 0, hours: 0, minutes: 0 });
  });

  it("Ländernamen in der Sprache des Kontos; Unbekanntes bleibt unbekannt", () => {
    expect(countryName("ME", "me")).toBe("Crna Gora");
    expect(countryName("DE", "me")).toBe("Njemačka");
    expect(countryName("ME", "en")).toBe("Montenegro");
    expect(countryName("de", "de")).toBe("Deutschland");
    expect(countryName("XX", "me")).toBeNull();
    expect(countryName("T1", "me")).toBeNull();
    expect(countryName("", "de")).toBeNull();
    expect(countryName("Montenegro", "en")).toBeNull();
  });
});
