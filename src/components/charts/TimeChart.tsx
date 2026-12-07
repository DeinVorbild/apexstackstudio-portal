"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import type { Lang } from "@/lib/langs";
import { formatNumber } from "./number";
import { lineAndArea, segments, type Point } from "./path";
import type { Axis } from "./scale";
import styles from "./charts.module.css";

export interface ChartSeries {
  key: string;
  /** Name für Legende, Zeiger und Tabelle */
  name: string;
  /** ein Wert je Punkt; null = keine Daten (wird nie als 0 gezeichnet) */
  values: Array<number | null>;
  kind: "bars" | "area" | "line";
  tone: "accent" | "ink";
}

export interface ChartTick {
  index: number;
  text: string;
  /** entfällt auf schmalen Flächen */
  minor: boolean;
}

/** Prozentangabe für SVG-Attribute (x, y, width, height) – so skaliert das Diagramm ohne Messen. */
const pct = (v: number) => `${Math.round(v * 10000) / 100}%`;

/**
 * Verlauf über Tage: Säulen (bis etwa 45 Punkte) oder Fläche/Linie (längere Reihen), dazu bei Bedarf
 * eine zweite Reihe als Linie. Alle Daten kommen als Props; Achse und Beschriftungen rechnet der
 * Server aus den Daten (scale.ts) und reicht fertige Texte durch.
 *
 * Gezeichnet wird ausschließlich mit SVG-Attributen in Prozent – ohne Inline-Styles (die strenge
 * Content-Security-Policy des Panels lässt keine zu) und ohne Messen im Browser. Die Bewegung beim
 * Erscheinen ist reines CSS und läuft auch ohne JavaScript.
 *
 * Zugänglich: Die Fläche hat einen Namen, lässt sich mit Tab erreichen und mit den Pfeiltasten Tag
 * für Tag ablesen (Pos1/Ende, Escape); der Wert unter dem Zeiger wird angesagt. Alle Zahlen stehen
 * zusätzlich als Tabelle für Vorleseprogramme daneben.
 */
export function TimeChart({
  lang,
  labels,
  ticks,
  series,
  axis,
  alt,
  caption,
  dayHeader,
  noData,
  todayIndex = null,
  size = "md",
  legend = series.length > 1,
}: {
  lang: Lang;
  /** je Punkt die lange Beschriftung, z. B. „sri, 4. nov“ */
  labels: readonly string[];
  ticks: readonly ChartTick[];
  series: readonly ChartSeries[];
  axis: Axis;
  /** Kurzbeschreibung des Diagramms */
  alt: string;
  /** Überschrift der Tabelle */
  caption: string;
  dayHeader: string;
  /** Text für „keine Daten“ an einem Tag */
  noData: string;
  /** laufender Tag (wird hervorgehoben) */
  todayIndex?: number | null;
  size?: "md" | "sm";
  /** Legende zeigen – Vorgabe: nur bei mehr als einer Reihe */
  legend?: boolean;
}) {
  const gradient = useId();
  const plot = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const n = labels.length;
  const bars = series.find((s) => s.kind === "bars") ?? null;
  const lines = series.filter((s) => s.kind !== "bars");
  const top = axis.max > 0 ? axis.max : 1;
  const xOf = (i: number) => (bars ? (i + 0.5) / n : n > 1 ? i / (n - 1) : 0.5);
  const yOf = (v: number) => 1 - Math.min(1, Math.max(0, v / top));
  const density = n <= 8 ? "week" : n <= 31 ? "month" : "long";
  const share = n <= 8 ? 0.5 : n <= 16 ? 0.62 : n <= 31 ? 0.7 : 0.78;
  // Eckenradius der Säulen in px – kleiner, je dichter die Reihe
  const radius = n <= 8 ? 4 : n <= 16 ? 3 : n <= 31 ? 2.5 : 1.5;

  // Zeiger: Punkt unter der Maus bzw. dem Finger; ein Antippen bleibt stehen, bis man daneben tippt.
  useEffect(() => {
    if (active === null) return;
    const away = (event: Event) => {
      if (plot.current && !plot.current.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [active]);

  const indexAt = (event: PointerEvent<HTMLDivElement>): number | null => {
    const rect = plot.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || n === 0) return null;
    const ratio = (event.clientX - rect.left) / rect.width;
    const raw = bars ? Math.floor(ratio * n) : Math.round(ratio * (n - 1));
    return Math.min(n - 1, Math.max(0, raw));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    let next: number | null | undefined;
    if (event.key === "ArrowRight") next = active === null ? n - 1 : Math.min(n - 1, active + 1);
    else if (event.key === "ArrowLeft") next = active === null ? n - 1 : Math.max(0, active - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = n - 1;
    else if (event.key === "Escape") next = null;
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };

  const valueText = (v: number | null | undefined) => (v === null || v === undefined ? noData : formatNumber(v, lang));
  const activeTop =
    active === null
      ? null
      : Math.min(1, ...series.map((s) => s.values[active]).filter((v): v is number => typeof v === "number").map(yOf));

  // Lage des Zeigers über das CSSOM setzen (kein style-Attribut im HTML)
  useLayoutEffect(() => {
    if (active === null || !tip.current) return;
    tip.current.style.setProperty("--x", pct(xOf(active)));
    tip.current.style.setProperty("--y", pct(activeTop ?? 0.5));
  });

  if (n === 0) return <p className={styles.chartEmpty}>{noData}</p>;

  return (
    <div className={styles.chartWrap} data-size={size}>
      {legend ? (
        <ul className={styles.legend}>
          {series.map((s) => (
            <li key={s.key}>
              <span className={styles.legendKey} data-tone={s.tone} data-kind={s.kind} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.chart} data-density={density}>
        <div className={styles.axisY} aria-hidden="true">
          {[...axis.ticks].reverse().map((v) => (
            <span key={v}>{formatNumber(v, lang)}</span>
          ))}
        </div>
        <div
          ref={plot}
          className={styles.plot}
          role="group"
          aria-label={alt}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse" || event.buttons > 0) {
              const index = indexAt(event);
              if (index !== active) setActive(index);
            }
          }}
          onPointerDown={(event) => setActive(indexAt(event))}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setActive(null);
          }}
        >
          <div className={styles.gridLines} aria-hidden="true">
            {axis.ticks.map((v) => (
              <i key={v} />
            ))}
          </div>

          {lines.length > 0 ? (
            <div className={styles.wipe} aria-hidden="true">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" className={styles.areaTop} />
                    <stop offset="1" className={styles.areaEnd} />
                  </linearGradient>
                </defs>
                {lines.map((s) =>
                  segments(s.values).map((run) => {
                    const points: Point[] = run.map((p) => ({ x: xOf(p.index) * 100, y: yOf(p.value) * 100 }));
                    const shape = lineAndArea(points, run.length <= 60);
                    const first = run[0]?.index ?? 0;
                    return (
                      <g key={`${s.key}-${first}`}>
                        {s.kind === "area" && run.length > 1 ? <path d={shape.area} fill={`url(#${gradient})`} /> : null}
                        {run.length > 1 ? (
                          <path d={shape.line} className={styles.line} data-tone={s.tone} vectorEffect="non-scaling-stroke" />
                        ) : null}
                      </g>
                    );
                  }),
                )}
              </svg>
            </div>
          ) : null}

          <svg className={styles.marks} width="100%" height="100%" aria-hidden="true" focusable="false">
            {bars ? (
              <>
                <defs>
                  <linearGradient id={`${gradient}-bar`} x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0" className={styles.barLow} />
                    <stop offset="1" className={styles.barHigh} />
                  </linearGradient>
                </defs>
                <g>
                  {bars.values.map((v, i) => {
                    const h = typeof v === "number" ? 1 - yOf(v) : 0;
                    const state = active === i ? "on" : todayIndex === i ? "today" : undefined;
                    return (
                      <rect
                        key={i}
                        className={styles.bar}
                        data-state={state}
                        x={pct((i + (1 - share) / 2) / n)}
                        y={pct(1 - h)}
                        width={pct(share / n)}
                        height={pct(h)}
                        rx={radius}
                        fill={`url(#${gradient}-bar)`}
                      />
                    );
                  })}
                </g>
              </>
            ) : null}
            {/* Punkte: bei kurzen Reihen (bis 14 Tage) jeder Tag, sonst nur der laufende */}
            {lines.map((s) => (
              <g key={s.key} className={styles.dots}>
                {s.values.map((v, i) =>
                  typeof v === "number" && (n <= 14 || i === todayIndex) ? (
                    <circle
                      key={i}
                      className={styles.dot}
                      data-tone={s.tone}
                      data-today={i === todayIndex ? "" : undefined}
                      cx={pct(xOf(i))}
                      cy={pct(yOf(v))}
                      r={n <= 14 ? 4 : 3.5}
                    />
                  ) : null,
                )}
              </g>
            ))}
            {active !== null ? (
              <g>
                {!bars ? <line className={styles.guide} x1={pct(xOf(active))} x2={pct(xOf(active))} y1="0" y2="100%" /> : null}
                {lines.map((s) => {
                  const v = s.values[active];
                  return typeof v === "number" ? (
                    <circle key={s.key} className={styles.dotOn} data-tone={s.tone} cx={pct(xOf(active))} cy={pct(yOf(v))} r="5.5" />
                  ) : null;
                })}
              </g>
            ) : null}
          </svg>

          {active !== null ? (
            <div ref={tip} className={styles.tip} aria-hidden="true">
              <b>{labels[active]}</b>
              {series.map((s) => (
                <span key={s.key}>
                  {series.length > 1 ? `${s.name}: ` : ""}
                  {valueText(s.values[active])}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <span aria-hidden="true" />
        <svg className={styles.axisX} width="100%" height="24" aria-hidden="true" focusable="false">
          {ticks.map((tick) => {
            const x = xOf(tick.index);
            const edge = x > 0.94 ? "end" : x < 0.06 ? "start" : "middle";
            return (
              <text
                key={tick.index}
                className={styles.tick}
                data-minor={tick.minor ? "" : undefined}
                x={edge === "end" ? "100%" : edge === "start" ? "0%" : pct(x)}
                y="17"
                textAnchor={edge}
              >
                {tick.text}
              </text>
            );
          })}
        </svg>
      </div>

      <p className="sr-only" aria-live="polite">
        {active !== null
          ? `${labels[active]}: ${series.map((s) => `${s.name} ${valueText(s.values[active])}`).join(", ")}`
          : ""}
      </p>
      {/* im eigenen Kasten: eine Tabelle selbst ließe sich nicht auf 1 px beschneiden und stünde seitlich über */}
      <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{dayHeader}</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, i) => (
            <tr key={i}>
              <th scope="row">{label}</th>
              {series.map((s) => (
                <td key={s.key}>{valueText(s.values[i])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
