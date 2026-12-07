import styles from "./UsedInviteScene.module.css";

/**
 * Kleine Szene für „Link schon benutzt“: Eine Pozivnica mit Gesicht schaut erschrocken, ein Stempel
 * knallt „ISKORIŠĆENO“ drauf, danach grinst sie und zwinkert ab und zu. Nur CSS-Animation (CSP-tauglich,
 * keine Inline-Styles); bei „Bewegung reduzieren“ steht sofort das Endbild da.
 */
export function UsedInviteScene({ stamp, ticket }: { stamp: string; ticket: string }) {
  return (
    <div className={styles.scene}>
      <svg viewBox="0 0 320 210" className={styles.svg} aria-hidden="true" focusable="false">
        {/* Schatten */}
        <ellipse cx="160" cy="186" rx="96" ry="8" className={styles.shadow} />

        <g className={styles.ticket}>
          <g className={styles.float}>
            <path
              className={styles.paper}
              d="M74 64 H246 a14 14 0 0 1 14 14 V102 a12 12 0 0 0 0 24 V150 a14 14 0 0 1 -14 14 H74 a14 14 0 0 1 -14 -14 V126 a12 12 0 0 0 0 -24 V78 a14 14 0 0 1 14 -14 Z"
            />
            <line x1="120" y1="72" x2="120" y2="156" className={styles.perforation} />

            {/* Gesicht auf dem Abschnitt */}
            <g className={styles.eyes}>
              <ellipse cx="81" cy="106" rx="3.4" ry="4.2" className={styles.ink} />
              <ellipse cx="99" cy="106" rx="3.4" ry="4.2" className={styles.ink} />
            </g>
            <ellipse cx="90" cy="125" rx="4" ry="5" className={`${styles.ink} ${styles.mouthO}`} />
            <path d="M81 121 Q90 131 99 121" className={styles.mouthSmile} />
            <ellipse cx="74" cy="117" rx="4" ry="2.4" className={styles.blush} />
            <ellipse cx="106" cy="117" rx="4" ry="2.4" className={styles.blush} />

            <text x="134" y="88" className={styles.label}>
              {ticket}
            </text>
            <rect x="134" y="140" width="62" height="5" rx="2.5" className={styles.bar} />
            <rect x="134" y="150" width="40" height="5" rx="2.5" className={styles.bar} />

            {/* Abdruck des Stempels */}
            <g className={styles.imprintPos}>
              <g className={styles.imprint}>
                <rect x="-58" y="-15" width="116" height="30" rx="6" className={styles.imprintBox} />
                <text x="0" y="5.5" className={styles.imprintText}>
                  {stamp}
                </text>
              </g>
            </g>
          </g>
        </g>

        {/* Funken beim Aufprall */}
        <g className={styles.burstPos}>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <g key={deg} transform={`rotate(${deg})`}>
              <line x1="0" y1="-50" x2="0" y2="-62" className={styles.spark} />
            </g>
          ))}
        </g>

        {/* Stempel */}
        <g className={styles.stampPos}>
          <g className={styles.stamp}>
            <rect x="-11" y="-74" width="22" height="34" rx="10" className={styles.handle} />
            <rect x="-5" y="-44" width="10" height="18" className={styles.handle} />
            <rect x="-34" y="-28" width="68" height="14" rx="4" className={styles.handle} />
            <rect x="-38" y="-14" width="76" height="12" rx="3" className={styles.rubber} />
          </g>
        </g>
      </svg>
    </div>
  );
}
