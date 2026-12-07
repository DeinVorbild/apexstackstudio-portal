/** Linien für die Diagramme. Koordinaten 0–100 in beiden Richtungen (gestrecktes SVG). */
export interface Point {
  x: number;
  y: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Gerade Verbindung – für sehr dichte Reihen und als Ersatz bei weniger als drei Punkten. */
export function straightPath(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${r2(p.x)} ${r2(p.y)}`).join(" ");
}

/** Weiche Linie durch alle Punkte, ohne Überschwingen (monotone kubische Interpolation). */
export function smoothPath(points: readonly Point[]): string {
  const n = points.length;
  if (n < 3) return straightPath(points);
  const px = points.map((p) => p.x);
  const py = points.map((p) => p.y);
  const at = (list: number[], i: number) => list[i] ?? 0;

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = at(px, i + 1) - at(px, i);
    slope[i] = at(dx, i) === 0 ? 0 : (at(py, i + 1) - at(py, i)) / at(dx, i);
  }
  const t: number[] = [at(slope, 0)];
  for (let i = 1; i < n - 1; i++) {
    t[i] = at(slope, i - 1) * at(slope, i) <= 0 ? 0 : (at(slope, i - 1) + at(slope, i)) / 2;
  }
  t[n - 1] = at(slope, n - 2);
  for (let i = 0; i < n - 1; i++) {
    const s = at(slope, i);
    if (s === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = at(t, i) / s;
    const b = at(t, i + 1) / s;
    const length = a * a + b * b;
    if (length > 9) {
      const k = 3 / Math.sqrt(length);
      t[i] = k * a * s;
      t[i + 1] = k * b * s;
    }
  }
  let d = `M ${r2(at(px, 0))} ${r2(at(py, 0))}`;
  for (let i = 0; i < n - 1; i++) {
    const h = at(dx, i) / 3;
    d +=
      ` C ${r2(at(px, i) + h)} ${r2(at(py, i) + at(t, i) * h)},` +
      ` ${r2(at(px, i + 1) - h)} ${r2(at(py, i + 1) - at(t, i + 1) * h)},` +
      ` ${r2(at(px, i + 1))} ${r2(at(py, i + 1))}`;
  }
  return d;
}

/**
 * Zerlegt eine Reihe mit Lücken (null = keine Daten) in zusammenhängende Stücke. Eine Lücke wird
 * nie überbrückt – sonst sähe „keine Daten“ aus wie ein Wert.
 */
export function segments<T>(values: readonly (T | null)[]): Array<Array<{ index: number; value: T }>> {
  const out: Array<Array<{ index: number; value: T }>> = [];
  let run: Array<{ index: number; value: T }> = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (run.length) out.push(run);
      run = [];
    } else {
      run.push({ index, value });
    }
  });
  if (run.length) out.push(run);
  return out;
}

/** Linie und Fläche (bis zur Grundlinie) eines zusammenhängenden Stücks. */
export function lineAndArea(points: readonly Point[], smooth: boolean): { line: string; area: string } {
  const line = smooth ? smoothPath(points) : straightPath(points);
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return { line: "", area: "" };
  return { line, area: `${line} L ${r2(last.x)} 100 L ${r2(first.x)} 100 Z` };
}
