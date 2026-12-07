import type { ReactElement, ReactNode } from "react";
import type { AddonCode } from "./catalog";
import s from "./AddonArt.module.css";

/**
 * Bild je Katalog-Eintrag: kleine, flache Zeichnung einer Oberfläche (Fenster, Telefon, Blatt) auf
 * 200 × 120. Alles ist eigenes SVG im Dokument – kein Bild von außen, kein Netz. Farben und
 * Linienstärke kommen aus ./AddonArt.module.css (nur Variablen des Panels, ohne Inline-Styles,
 * damit die strenge CSP nichts abweist). Orange zeigt, was dazukommt oder geändert wird.
 * Die Bilder sind Schmuck: Was der Eintrag bedeutet, sagen Titel und Beschreibung daneben.
 */

/** Platzhalter für eine Zeile Text */
function Bar({ x, y, w, h = 4, tone = "mute" }: { x: number; y: number; w: number; h?: number; tone?: "mute" | "ink" | "accent" }) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} className={s[tone]} />;
}

/** Browserfenster 156 × 88 ab (22, 16); der Inhalt beginnt bei y = 34 */
function Browser({ children, header }: { children: ReactNode; header?: ReactNode }) {
  return (
    <>
      <rect x={22} y={16} width={156} height={88} rx={10} className={s.card} />
      <path d="M22 34h156" className={s.hair} />
      <circle cx={33} cy={25} r={2} className={s.mute} />
      <circle cx={40} cy={25} r={2} className={s.mute} />
      <circle cx={47} cy={25} r={2} className={s.mute} />
      {header}
      {children}
    </>
  );
}

/** Telefon 60 × 104; der Inhalt wird in eigenen Koordinaten gezeichnet (0–60 × 0–104) */
function Phone({ x, children }: { x: number; children: ReactNode }) {
  return (
    <g transform={`translate(${x} 8)`}>
      <rect x={0} y={0} width={60} height={104} rx={11} className={s.card} />
      <rect x={22} y={6} width={16} height={3} rx={1.5} className={s.mute} />
      {children}
    </g>
  );
}

/** QR-Raster aus 9 × 9 Feldern: drei Suchmuster und feste Punkte dazwischen */
const QR_DOTS: ReadonlyArray<readonly [number, number]> = [
  [4, 0], [5, 1], [4, 2], [0, 4], [2, 4], [4, 4], [6, 4], [8, 4], [5, 5],
  [7, 5], [4, 6], [6, 6], [8, 6], [5, 7], [4, 8], [6, 8], [8, 8], [7, 7],
];
const QR_FINDERS: ReadonlyArray<readonly [number, number]> = [[0, 0], [6, 0], [0, 6]];

function Qr({ x, y, m }: { x: number; y: number; m: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {QR_FINDERS.map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <rect x={cx * m} y={cy * m} width={3 * m} height={3 * m} rx={m * 0.5} className={s.ink} />
          <rect x={(cx + 0.8) * m} y={(cy + 0.8) * m} width={1.4 * m} height={1.4 * m} rx={m * 0.25} className={s.paper} />
        </g>
      ))}
      {QR_DOTS.map(([cx, cy]) => (
        <rect key={`${cx}-${cy}`} x={cx * m} y={cy * m} width={m} height={m} rx={m * 0.25} className={s.ink} />
      ))}
    </g>
  );
}

/** Plus auf oranger Fläche */
function Plus({ cx, cy, r = 4 }: { cx: number; cy: number; r?: number }) {
  return <path d={`M${cx - r} ${cy}h${2 * r}M${cx} ${cy - r}v${2 * r}`} className={s.onAccentLine} />;
}

/** Stift im orangen Kreis: „hier wird etwas geändert“ */
function PencilBadge({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <circle r={10} className={s.accent} />
      <path d="M-4.5 4.5l1-3.6 6-6 2.6 2.6-6 6z" className={s.onAccentLine} />
    </g>
  );
}

/** Auswahlrahmen mit vier Anfassern */
function Selection({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={2} className={s.accentLine} />
      {[
        [x, y],
        [x + w, y],
        [x, y + h],
        [x + w, y + h],
      ].map(([px, py]) => (
        <rect key={`${px}-${py}`} x={(px ?? 0) - 2.5} y={(py ?? 0) - 2.5} width={5} height={5} rx={1} className={s.node} />
      ))}
    </>
  );
}

// ---- Website -----------------------------------------------------------------------------------

function ExtraLanguage() {
  return (
    <Browser
      header={
        <>
          <rect x={116} y={19} width={24} height={12} rx={6} className={s.soft} />
          <text x={128} y={28.2} className={s.labelQuiet}>ME</text>
          <rect x={144} y={19} width={24} height={12} rx={6} className={s.accent} />
          <text x={156} y={28.2} className={s.labelOnAccent}>EN</text>
        </>
      }
    >
      <Bar x={34} y={46} w={58} h={6} tone="ink" />
      <Bar x={34} y={60} w={92} />
      <Bar x={34} y={69} w={80} />
      <Bar x={34} y={78} w={86} />
      <Bar x={34} y={87} w={52} />
      <rect x={138} y={46} width={28} height={45} rx={6} className={s.soft} />
    </Browser>
  );
}

function ExtraPage() {
  return (
    <Browser>
      <Bar x={34} y={45} w={18} />
      <Bar x={58} y={45} w={18} />
      <Bar x={82} y={45} w={18} />
      <rect x={108} y={40} width={34} height={14} rx={7} className={s.accent} />
      <Plus cx={125} cy={47} />
      <rect x={34} y={62} width={132} height={34} rx={6} className={s.soft} />
      <Bar x={44} y={70} w={46} h={5} tone="ink" />
      <Bar x={44} y={81} w={98} />
      <Bar x={44} y={88} w={66} />
    </Browser>
  );
}

function ContactForm() {
  return (
    <>
      <rect x={40} y={10} width={120} height={100} rx={10} className={s.card} />
      <rect x={52} y={22} width={96} height={14} rx={5} className={s.card} />
      <Bar x={58} y={27} w={34} />
      <rect x={52} y={42} width={96} height={14} rx={5} className={s.card} />
      <Bar x={58} y={47} w={52} />
      <rect x={52} y={62} width={96} height={24} rx={5} className={s.card} />
      <Bar x={58} y={68} w={76} />
      <Bar x={58} y={76} w={48} />
      <rect x={102} y={92} width={46} height={12} rx={6} className={s.accent} />
      <path d="M118 98h14M128 94.5l4 3.5-4 3.5" className={s.onAccentLine} />
    </>
  );
}

function QrMenu() {
  return (
    <>
      <Phone x={28}>
        <Bar x={10} y={20} w={26} h={5} tone="ink" />
        {[36, 50, 64, 78].map((y) => (
          <g key={y}>
            <circle cx={14} cy={y + 2} r={4} className={s.soft} />
            <Bar x={23} y={y} w={y === 50 ? 20 : 27} />
          </g>
        ))}
      </Phone>
      <rect x={110} y={16} width={64} height={78} rx={9} className={s.card} />
      <Qr x={119.5} y={25} m={5} />
      <Bar x={127} y={80} w={30} tone="accent" />
      <path d="M130 94v9M154 94v9M118 103h48" className={s.line} />
    </>
  );
}

function Editor() {
  return (
    <Browser>
      <rect x={34} y={44} width={54} height={50} rx={6} className={s.soft} />
      <circle cx={49} cy={58} r={5} className={s.mute} />
      <path d="M38 89l15-17 9 9 7-6 15 14z" className={s.mute} />
      <Bar x={100} y={46} w={44} h={5} tone="ink" />
      <Bar x={100} y={58} w={58} />
      <Bar x={100} y={66} w={46} />
      <rect x={100} y={78} width={42} height={15} rx={5} className={s.accentLine} />
      <Bar x={106} y={83.5} w={16} tone="ink" />
      <path d="M127 81.5v8" className={s.accentLine} />
      <PencilBadge cx={160} cy={85} />
    </Browser>
  );
}

function Copywriting() {
  return (
    <>
      <rect x={44} y={10} width={112} height={100} rx={10} className={s.card} />
      <text x={80} y={50} className={s.glyph}>Aa</text>
      <path d="M107 26v26" className={s.accentLine} />
      <Bar x={58} y={66} w={84} />
      <Bar x={58} y={75} w={84} />
      <Bar x={58} y={84} w={70} />
      <Bar x={58} y={93} w={44} />
    </>
  );
}

function GoogleProfile() {
  return (
    <>
      <rect x={22} y={16} width={74} height={88} rx={10} className={s.card} />
      <rect x={30} y={24} width={20} height={30} rx={4} className={s.soft} />
      <rect x={68} y={72} width={20} height={24} rx={4} className={s.soft} />
      <path d="M22 64h74M59 16v88" className={s.hair} />
      <path d="M59 68s13-11.5 13-21.5a13 13 0 0 0-26 0C46 56.5 59 68 59 68z" className={s.accent} />
      <circle cx={59} cy={46.5} r={4.5} className={s.paper} />

      <rect x={104} y={16} width={74} height={88} rx={10} className={s.card} />
      <circle cx={122} cy={36} r={9} className={s.ink} />
      <Bar x={137} y={30} w={30} h={5} tone="ink" />
      <Bar x={137} y={40} w={20} />
      <circle cx={129} cy={43} r={5.5} className={s.accent} />
      <path d="M126.4 43l1.9 1.9 3.3-3.7" className={s.onAccentLine} />
      {[60, 72, 84].map((y, i) => (
        <g key={y}>
          <circle cx={116} cy={y + 2} r={3} className={s.soft} />
          <Bar x={124} y={y} w={[42, 32, 38][i] ?? 36} />
        </g>
      ))}
    </>
  );
}

function LogoMark({ x, y, k }: { x: number; y: number; k: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <circle cx={16} cy={18} r={16} className={s.accent} />
      <rect x={20} y={2} width={30} height={30} rx={8} className={s.ink} />
    </g>
  );
}

function LogoPack() {
  return (
    <>
      <rect x={24} y={16} width={88} height={88} rx={16} className={s.card} />
      <LogoMark x={43} y={43} k={1} />
      <Selection x={38} y={38} w={60} h={44} />
      <rect x={124} y={16} width={52} height={36} rx={8} className={s.card} />
      <LogoMark x={132} y={28} k={0.3} />
      <Bar x={152} y={32} w={16} />
      <rect x={124} y={62} width={42} height={42} rx={9} className={s.card} />
      <LogoMark x={132.5} y={74} k={0.5} />
    </>
  );
}

function QrPoster() {
  return (
    <>
      <rect x={32} y={8} width={68} height={104} rx={8} className={s.card} />
      <Bar x={44} y={19} w={44} h={6} tone="ink" />
      <Qr x={43.5} y={34} m={5} />
      <Bar x={44} y={89} w={44} />
      <Bar x={44} y={98} w={28} tone="accent" />
      <rect x={120} y={40} width={52} height={60} rx={8} className={s.card} />
      <Qr x={130.25} y={48} m={3.5} />
      <Bar x={132} y={88} w={28} tone="accent" />
      <path d="M114 106h64" className={s.line} />
    </>
  );
}

function SocialStart() {
  return (
    <>
      <rect x={30} y={10} width={140} height={100} rx={12} className={s.card} />
      <path d="M30.75 44V22a11.25 11.25 0 0 1 11.25-11.250h116A11.25 11.25 0 0 1 169.25 22v22z" className={s.peach} />
      <circle cx={58} cy={46} r={17} className={s.paper} />
      <circle cx={58} cy={46} r={13.5} className={s.accent} />
      <Bar x={84} y={52} w={44} h={6} tone="ink" />
      <Bar x={84} y={63} w={28} />
      <rect x={136} y={51} width={24} height={12} rx={6} className={s.card} />
      <rect x={42} y={78} width={36} height={24} rx={5} className={s.soft} />
      <rect x={82} y={78} width={36} height={24} rx={5} className={s.soft} />
      <rect x={122} y={78} width={36} height={24} rx={5} className={s.soft} />
    </>
  );
}

function BookingEmbed() {
  const days: ReactElement[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const picked = row === 1 && col === 3;
      const taken = (row === 0 && col < 2) || (row === 2 && col === 5);
      days.push(
        <rect
          key={`${row}-${col}`}
          x={104 + col * 10}
          y={60 + row * 10}
          width={6}
          height={6}
          rx={2}
          className={picked ? s.accent : taken ? s.soft : s.mute}
        />,
      );
    }
  }
  return (
    <Browser>
      <Bar x={34} y={46} w={40} h={5} tone="ink" />
      <Bar x={34} y={58} w={48} />
      <Bar x={34} y={66} w={40} />
      <Bar x={34} y={74} w={44} />
      <rect x={96} y={42} width={70} height={54} rx={8} className={s.accentLine} />
      <Bar x={104} y={49.5} w={24} tone="ink" />
      <path d="M152 49.500l-3 2.5 3 2.500M157 49.500l3 2.5-3 2.5" className={s.hair} />
      {days}
    </Browser>
  );
}

function SiteChange() {
  return (
    <Browser>
      <Bar x={36} y={48.5} w={62} h={7} tone="ink" />
      <Selection x={30} y={42} w={76} h={20} />
      <Bar x={34} y={72} w={88} />
      <Bar x={34} y={80} w={72} />
      <Bar x={34} y={88} w={80} />
      <rect x={136} y={44} width={30} height={50} rx={6} className={s.soft} />
      <PencilBadge cx={118} cy={66} />
    </Browser>
  );
}

// ---- App ---------------------------------------------------------------------------------------

function AppFeature() {
  return (
    <>
      <Phone x={70}>
        <Bar x={10} y={20} w={24} h={5} tone="ink" />
        <rect x={8} y={33} width={44} height={15} rx={5} className={s.soft} />
        <rect x={8} y={52} width={44} height={15} rx={5} className={s.soft} />
        <rect x={8} y={74} width={44} height={18} rx={9} className={s.accent} />
        <Plus cx={30} cy={83} />
      </Phone>
      <path d="M140 76l7-3M141 84h8M140 92l7 3" className={s.accentLine} />
      <path d="M60 76l-7-3M59 84h-8M60 92l-7 3" className={s.accentLine} />
    </>
  );
}

function AppChange() {
  return (
    <>
      <Phone x={70}>
        <Bar x={10} y={20} w={24} h={5} tone="ink" />
        <rect x={8} y={33} width={44} height={15} rx={5} className={s.soft} />
        <Bar x={14} y={60} w={22} tone="ink" />
        <Bar x={14} y={67} w={14} />
        <rect x={8} y={80} width={44} height={15} rx={5} className={s.soft} />
      </Phone>
      <Selection x={77} y={62} w={46} h={20} />
      <PencilBadge cx={134} cy={62} />
    </>
  );
}

function AppLanguage() {
  return (
    <Phone x={70}>
      <Bar x={10} y={20} w={22} h={5} tone="ink" />
      <rect x={8} y={34} width={44} height={15} rx={7.5} className={s.soft} />
      <text x={22} y={44.7} className={s.labelQuiet}>ME</text>
      <rect x={8} y={54} width={44} height={15} rx={7.5} className={s.accent} />
      <text x={22} y={64.7} className={s.labelOnAccent}>EN</text>
      <path d="M38.5 61.500l2.2 2.2 3.8-4.4" className={s.onAccentLine} />
      <rect x={8} y={74} width={44} height={15} rx={7.5} className={s.soft} />
      <text x={22} y={84.7} className={s.labelQuiet}>DE</text>
    </Phone>
  );
}

// ---- beides ------------------------------------------------------------------------------------

function Other() {
  return (
    <>
      <path
        d="M56 18h88a14 14 0 0 1 14 14v38a14 14 0 0 1-14 14H92l-18 15V84H56a14 14 0 0 1-14-14V32a14 14 0 0 1 14-14z"
        className={s.card}
      />
      <circle cx={82} cy={51} r={4} className={s.ink} />
      <circle cx={100} cy={51} r={4} className={s.ink} />
      <circle cx={118} cy={51} r={4} className={s.ink} />
      <circle cx={156} cy={24} r={11} className={s.accent} />
      <Plus cx={156} cy={24} />
    </>
  );
}

const ART: Record<AddonCode, () => ReactElement> = {
  "extra-language": ExtraLanguage,
  "extra-page": ExtraPage,
  "contact-form": ContactForm,
  "qr-menu": QrMenu,
  "editor": Editor,
  "copywriting": Copywriting,
  "google-profile": GoogleProfile,
  "logo-pack": LogoPack,
  "qr-poster": QrPoster,
  "social-start": SocialStart,
  "booking-embed": BookingEmbed,
  "site-change": SiteChange,
  "app-feature": AppFeature,
  "app-change": AppChange,
  "app-language": AppLanguage,
  "other": Other,
};

export function AddonArt({ code }: { code: AddonCode }) {
  const Picture = ART[code];
  return (
    <svg viewBox="0 0 200 120" className={s.art} aria-hidden="true" focusable="false">
      <Picture />
    </svg>
  );
}
