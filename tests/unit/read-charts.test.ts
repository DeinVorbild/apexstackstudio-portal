import { describe, expect, it } from "vitest";
import { lineAndArea, segments, smoothPath, straightPath } from "@/components/charts/path";
import { niceAxis, pickTicks } from "@/components/charts/scale";
import { axisFor, chartKind, dayAxis } from "@/components/panel/read/chart-data";

/** Achsen und Linien der Diagramme werden aus den Daten gerechnet – für beliebig viele Einträge. */

describe("Achse aus den Daten", () => {
  it("runde Obergrenze über dem größten Wert, Teilstriche gleichmäßig ab 0", () => {
    expect(niceAxis(221)).toEqual({ max: 300, ticks: [0, 100, 200, 300] });
    expect(niceAxis(588)).toEqual({ max: 600, ticks: [0, 200, 400, 600] });
    expect(niceAxis(100)).toEqual({ max: 100, ticks: [0, 50, 100] });
    expect(niceAxis(1836)).toEqual({ max: 2000, ticks: [0, 1000, 2000] });
    expect(niceAxis(60)).toEqual({ max: 60, ticks: [0, 20, 40, 60] });
    expect(niceAxis(74)).toEqual({ max: 75, ticks: [0, 25, 50, 75] });
  });

  it("kleine Zahlen: nur ganze Schritte (es werden Besuche gezählt, keine halben)", () => {
    expect(niceAxis(1)).toEqual({ max: 1, ticks: [0, 1] });
    expect(niceAxis(2)).toEqual({ max: 2, ticks: [0, 1, 2] });
    expect(niceAxis(5)).toEqual({ max: 6, ticks: [0, 2, 4, 6] });
    expect(niceAxis(7)).toEqual({ max: 10, ticks: [0, 5, 10] });
    for (const max of [1, 2, 3, 4, 5, 7, 9, 11, 13, 17, 23, 37, 51, 99, 101, 250, 999, 1001, 12345, 987654]) {
      const axis = niceAxis(max);
      expect(axis.max, `max ${max}`).toBeGreaterThanOrEqual(max);
      expect(axis.ticks[0]).toBe(0);
      expect(axis.ticks[axis.ticks.length - 1]).toBe(axis.max);
      expect(axis.ticks.every((t) => Number.isInteger(t))).toBe(true);
      expect(axis.ticks.length).toBeGreaterThanOrEqual(2);
      expect(axis.ticks.length).toBeLessThanOrEqual(5);
      // gleichmäßig: so lassen sich die Striche im Diagramm ohne Messen verteilen
      const step = (axis.ticks[1] ?? 0) - (axis.ticks[0] ?? 0);
      axis.ticks.forEach((t, i) => expect(t).toBe(i * step));
      // nicht verschwenderisch: der größte Wert liegt im obersten Abschnitt
      expect(max).toBeGreaterThan(axis.max - step);
    }
  });

  it("leere Reihe, 0, negative oder ungültige Werte: eine ruhige Achse statt eines Fehlers", () => {
    const empty = { max: 3, ticks: [0, 1, 2, 3] };
    expect(niceAxis(0)).toEqual(empty);
    expect(niceAxis(-5)).toEqual(empty);
    expect(niceAxis(Number.NaN)).toEqual(empty);
    expect(axisFor([])).toEqual(empty);
    expect(axisFor([null, null])).toEqual(empty);
  });

  it("mehrere Reihen teilen sich eine Achse; null zählt nicht mit", () => {
    expect(axisFor([120, 164, null], [300, 410, 395])).toEqual({ max: 600, ticks: [0, 200, 400, 600] });
    expect(axisFor([null, 4, 2])).toEqual({ max: 4, ticks: [0, 2, 4] });
  });
});

describe("Beschriftungen der Zeitachse", () => {
  it("bis 7 Tage jeder Tag; der letzte Tag (heute) ist immer beschriftet", () => {
    expect(pickTicks(7).map((t) => t.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(pickTicks(7).every((t) => !t.minor)).toBe(true);
    for (const n of [1, 2, 7, 14, 30, 31, 45, 60, 90, 180, 365]) {
      const ticks = pickTicks(n);
      expect(ticks[ticks.length - 1]?.index, `n=${n}`).toBe(n - 1);
      expect(ticks.every((t) => t.index >= 0 && t.index < n)).toBe(true);
      // aufsteigend, ohne Doppelte
      ticks.forEach((t, i) => i > 0 && expect(t.index).toBeGreaterThan(ticks[i - 1]?.index ?? -1));
    }
    expect(pickTicks(0)).toEqual([]);
  });

  it("30 Tage wöchentlich, 90 Tage alle zwei Wochen, 180 Tage alle 30 Tage", () => {
    expect(pickTicks(30).map((t) => t.index)).toEqual([1, 8, 15, 22, 29]);
    expect(pickTicks(90).map((t) => t.index)).toEqual([5, 19, 33, 47, 61, 75, 89]);
    expect(pickTicks(180).map((t) => t.index)).toEqual([29, 59, 89, 119, 149, 179]);
  });

  it("bei mehr als fünf Beschriftungen entfällt auf schmalen Flächen jede zweite – nie die letzte", () => {
    const ticks = pickTicks(90);
    expect(ticks.filter((t) => !t.minor).map((t) => t.index)).toEqual([5, 33, 61, 89]);
    expect(pickTicks(180).filter((t) => !t.minor).map((t) => t.index)).toEqual([59, 119, 179]);
    expect(pickTicks(30).some((t) => t.minor)).toBe(false);
    for (const n of [14, 90, 180]) {
      const all = pickTicks(n);
      expect(all[all.length - 1]?.minor).toBe(false);
      expect(all.filter((t) => !t.minor).length).toBeLessThanOrEqual(5);
    }
  });

  it("Wochentage aus dem Datum (bis 7 Tage), sonst Datum; heute wird benannt", () => {
    const now = Date.parse("2026-11-15T10:00:00.000Z");
    const week = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
    const axis = dayAxis(week, "me", now, "danas");
    expect(axis.ticks.map((t) => t.text)).toEqual(["pon", "uto", "sri", "čet", "pet", "sub", "ned"]);
    expect(axis.todayIndex).toBe(6);
    expect(axis.labels[6]).toBe("danas, 15. nov");
    expect(axis.labels[2]).toBe("sri, 11. nov");
    expect(dayAxis(week, "de", now, "heute").ticks.map((t) => t.text)).toEqual(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]);
    expect(dayAxis(week, "en", now, "today").labels[0]).toBe("Mon, 9 Nov");

    const month = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 17 + i)).toISOString().slice(0, 10));
    const long = dayAxis(month, "me", now, "danas");
    expect(long.ticks.map((t) => t.text)).toEqual(["18. okt", "25. okt", "1. nov", "8. nov", "15. nov"]);
    expect(long.labels).toHaveLength(30);
  });

  it("endet die Reihe nicht heute, wird kein Tag als „heute“ hervorgehoben", () => {
    const now = Date.parse("2026-11-15T10:00:00.000Z");
    const axis = dayAxis(["2026-10-01", "2026-10-02"], "de", now, "heute");
    expect(axis.todayIndex).toBeNull();
    expect(axis.labels).toEqual(["Do., 1. Okt.", "Fr., 2. Okt."]);
    expect(dayAxis([], "de", now, "heute")).toEqual({ labels: [], ticks: [], todayIndex: null });
    // Besucher-Tage sind UTC-Tage: kurz nach Mitternacht in Montenegro ist der UTC-Tag noch „heute“
    const early = Date.parse("2026-11-15T23:30:00.000Z");
    expect(dayAxis(["2026-11-15"], "me", early, "danas").todayIndex).toBe(0);
    expect(dayAxis(["2026-11-16"], "me", early, "danas").todayIndex).toBe(0);
  });

  it("Säulen bis 45 Punkte, darüber Fläche", () => {
    expect(chartKind(7)).toBe("bars");
    expect(chartKind(30)).toBe("bars");
    expect(chartKind(45)).toBe("bars");
    expect(chartKind(90)).toBe("area");
    expect(chartKind(180)).toBe("area");
  });
});

describe("Linien", () => {
  const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

  it("die weiche Linie geht durch alle Punkte und schwingt nie über die Werte hinaus", () => {
    const points = [0, 40, 10, 90, 90, 20, 60].map((y, i) => ({ x: i * 10, y }));
    const d = smoothPath(points);
    expect(d.startsWith("M 0 0")).toBe(true);
    expect(d.endsWith("60 60")).toBe(true);
    expect((d.match(/C/g) ?? []).length).toBe(points.length - 1);
    const ys = numbers(d).filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(90);
    expect(d).not.toContain("NaN");
  });

  it("ein oder zwei Punkte, gleiche Werte und doppelte x-Werte ergeben gültige Pfade", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 5, y: 5 }])).toBe("M 5 5");
    expect(smoothPath([{ x: 0, y: 1 }, { x: 10, y: 2 }])).toBe("M 0 1 L 10 2");
    expect(smoothPath([{ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 20, y: 5 }])).not.toContain("NaN");
    expect(smoothPath([{ x: 0, y: 5 }, { x: 0, y: 9 }, { x: 20, y: 5 }])).not.toContain("NaN");
    expect(straightPath([{ x: 0, y: 0 }, { x: 50, y: 25.555 }])).toBe("M 0 0 L 50 25.56");
  });

  it("Lücken (null) werden nie überbrückt: null ist kein Wert", () => {
    const runs = segments([3, 4, null, null, 7, null, 9, 9]);
    expect(runs.map((run) => run.map((p) => p.index))).toEqual([[0, 1], [4], [6, 7]]);
    expect(segments([null, null])).toEqual([]);
    expect(segments([])).toEqual([]);
    // eine echte 0 ist ein Wert und bleibt
    expect(segments([0, null, 0])).toEqual([[{ index: 0, value: 0 }], [{ index: 2, value: 0 }]]);
  });

  it("die Fläche schließt an der Grundlinie", () => {
    const shape = lineAndArea([{ x: 0, y: 40 }, { x: 50, y: 10 }, { x: 100, y: 30 }], false);
    expect(shape.line).toBe("M 0 40 L 50 10 L 100 30");
    expect(shape.area).toBe("M 0 40 L 50 10 L 100 30 L 100 100 L 0 100 Z");
    expect(lineAndArea([], true)).toEqual({ line: "", area: "" });
  });
});
