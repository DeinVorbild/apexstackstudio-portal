import styles from "./ServerScene.module.css";

export type ServerState = "up" | "down" | "unknown";

/**
 * Animierter Dedicated Server für „Sistem u pozadini“: Rack mit drei Einschüben (Lüftungsschlitze,
 * Laufwerksschächte, Status-LEDs in unregelmäßigem Takt, flackernde Aktivitäts-LED, drehender Lüfter,
 * wandernde Licht-Leiste). Datenpunkte fließen zu Handy (Apps) und Browser (Sajt).
 * Zustand: up = grün und Fluss · down = rot, Fluss steht, Warnzeichen · unknown = grau, still.
 * Nur CSS-Animation (CSP-tauglich, keine Inline-Styles); „Bewegung reduzieren“ zeigt das Endbild.
 */
export function ServerScene({
  state,
  phone = true,
  browser = true,
  size = "md",
}: {
  state: ServerState;
  /** Handy-Symbol zeigen (Kunde hat Apps) */
  phone?: boolean;
  /** Browser-Symbol zeigen (Kunde hat einen Sajt) */
  browser?: boolean;
  size?: "md" | "sm";
}) {
  const units = [0, 1, 2];
  return (
    <div className={styles.scene} data-state={state} data-size={size}>
      <svg viewBox="0 0 360 210" className={styles.svg} aria-hidden="true" focusable="false">
        <ellipse cx="112" cy="194" rx="92" ry="7" className={styles.shadow} />

        {/* Verbindungen */}
        {phone ? <path d="M196 76 C 236 76, 246 58, 282 58" className={styles.wire} /> : null}
        {browser ? <path d="M196 132 C 236 132, 246 146, 278 146" className={styles.wire} /> : null}

        {/* Datenpunkte: zum Handy */}
        {phone
          ? [0, 1, 2].map((i) => (
              <circle key={`p${i}`} r="3" className={`${styles.dot} ${styles.toPhone}`} data-i={i} />
            ))
          : null}
        {browser
          ? [0, 1, 2].map((i) => (
              <circle key={`b${i}`} r="3" className={`${styles.dot} ${styles.toBrowser}`} data-i={i} />
            ))
          : null}

        {/* Rack */}
        <g className={styles.rack}>
          <rect x="24" y="22" width="176" height="164" rx="14" className={styles.case} />
          <rect x="24" y="22" width="176" height="164" rx="14" className={styles.caseShine} />
          {units.map((u) => {
            const y = 34 + u * 50;
            return (
              <g key={u}>
                <rect x="34" y={y} width="156" height="42" rx="7" className={styles.unit} />
                {/* Lüftungsschlitze */}
                {[0, 1, 2, 3, 4].map((v) => (
                  <line key={v} x1={44 + v * 7} y1={y + 10} x2={44 + v * 7} y2={y + 32} className={styles.vent} />
                ))}
                {/* Laufwerksschächte bzw. Lüfter im ersten Einschub */}
                {u === 0 ? (
                  <g transform={`translate(102 ${y + 21})`}>
                    <circle r="15" className={styles.fanRing} />
                    <g className={styles.fan}>
                      {[0, 72, 144, 216, 288].map((deg) => (
                        <path key={deg} d="M0 -2 C 4 -6, 10 -9, 12 -3 C 8 -2, 4 0, 0 2 Z" transform={`rotate(${deg})`} className={styles.blade} />
                      ))}
                      <circle r="3" className={styles.hub} />
                    </g>
                  </g>
                ) : (
                  [0, 1, 2].map((d) => (
                    <g key={d}>
                      <rect x={84 + d * 24} y={y + 9} width="20" height="24" rx="3" className={styles.bay} />
                      <line x1={88 + d * 24} y1={y + 27} x2={100 + d * 24} y2={y + 27} className={styles.bayLine} />
                    </g>
                  ))
                )}
                {/* Status-LEDs */}
                <circle cx="166" cy={y + 14} r="3.6" className={styles.led} data-led={u * 2} />
                <circle cx="178" cy={y + 14} r="3.6" className={styles.led} data-led={u * 2 + 1} />
                <rect x="160" y={y + 25} width="24" height="5" rx="2.5" className={styles.activity} data-led={u} />
              </g>
            );
          })}
          {/* wandernde Licht-Leiste */}
          <rect x="44" y="180" width="136" height="2.5" rx="1.25" className={styles.track} />
          <rect x="44" y="180" width="34" height="2.5" rx="1.25" className={styles.sweep} />
        </g>

        {/* Handy */}
        {phone ? (
          <g className={styles.device} transform="translate(282 30)">
            <rect x="0" y="0" width="34" height="58" rx="8" className={styles.deviceBody} />
            <rect x="4" y="7" width="26" height="40" rx="3" className={styles.deviceScreen} />
            <rect x="12" y="51" width="10" height="2.5" rx="1.25" className={styles.deviceDetail} />
            <rect x="8" y="13" width="18" height="4" rx="2" className={styles.deviceUi} />
            <rect x="8" y="21" width="12" height="4" rx="2" className={styles.deviceUi} />
          </g>
        ) : null}

        {/* Browser */}
        {browser ? (
          <g className={styles.device} transform="translate(278 122)">
            <rect x="0" y="0" width="64" height="48" rx="7" className={styles.deviceBody} />
            <rect x="4" y="12" width="56" height="32" rx="3" className={styles.deviceScreen} />
            <circle cx="9" cy="6.5" r="2" className={styles.deviceDetail} />
            <circle cx="16" cy="6.5" r="2" className={styles.deviceDetail} />
            <circle cx="23" cy="6.5" r="2" className={styles.deviceDetail} />
            <rect x="9" y="18" width="30" height="4" rx="2" className={styles.deviceUi} />
            <rect x="9" y="26" width="44" height="4" rx="2" className={styles.deviceUiSoft} />
            <rect x="9" y="34" width="22" height="4" rx="2" className={styles.deviceUiSoft} />
          </g>
        ) : null}

        {/* Warnzeichen bei Ausfall */}
        <g className={styles.warn} transform="translate(186 20)">
          <circle r="15" className={styles.warnBg} />
          <path d="M0 -8 L8 6 L-8 6 Z" className={styles.warnIcon} />
          <line x1="0" y1="-3" x2="0" y2="1.5" className={styles.warnMark} />
          <circle cx="0" cy="4" r="0.9" className={styles.warnDot} />
        </g>
      </svg>
    </div>
  );
}
