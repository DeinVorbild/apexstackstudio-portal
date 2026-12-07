import type { ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CloudOff, Minus, Sparkles, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { Link } from "@/components/Link";
import { Reveal } from "@/components/charts/motion";
import { formatChange, type Trend } from "@/components/charts/number";
import { StateCard } from "@/components/panel/StateCard";
import type { Lang } from "@/lib/langs";
import { getSessionUser } from "@/server/request";
import type { Tone } from "./logic";
import styles from "./read.module.css";

/** Rahmen jeder lesenden Seite: setzt die Statusfarben und die Breite, nach der sich die Karten richten. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page} data-busy-scope="">
      {children}
    </div>
  );
}

/**
 * Seitenkopf: kleine Zeile, Überschrift, Einleitung; rechts (am Handy darunter) die Umschalter. Ohne eigenes `eyebrow` steht darüber der Name des Kunden – wie auf der
 * Startseite und in den Bereichen zum Mitmachen, damit alle Seiten gleich beginnen.
 */
export async function PageHead({
  eyebrow,
  title,
  intro,
  tools,
  children,
}: {
  eyebrow?: ReactNode;
  title: string;
  intro?: ReactNode;
  tools?: ReactNode;
  children?: ReactNode;
}) {
  const kicker = eyebrow ?? (await getSessionUser())?.customerName ?? null;
  return (
    <header className={styles.head}>
      <div className={styles.headText}>
        {kicker ? <p className={styles.eyebrow}>{kicker}</p> : null}
        <h1 className="mt-1 break-words text-site-headline text-site-fg-1">{title}</h1>
        {intro ? <p className="mt-3 max-w-[58ch] text-site-intro text-site-fg-2">{intro}</p> : null}
        {children}
      </div>
      {tools ? <div className={styles.tools}>{tools}</div> : null}
    </header>
  );
}

/** Zwischenüberschrift eines Abschnitts, optional mit Link rechts. */
export function SectionHead({ id, title, text, action }: { id?: string; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.sectionHead}>
      <div className="min-w-0">
        <h2 id={id} className="text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-site-fg-1">
          {title}
        </h2>
        {text ? <p className="mt-1 max-w-[62ch] text-site-small text-site-fg-2">{text}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Karte mit Beschriftung oben; läuft an, sobald sie zu sehen ist (Reveal). */
export function Card({
  label,
  aside,
  className = "",
  children,
  as = "div",
  tone,
  level = 3,
}: {
  label?: ReactNode;
  /** rechts neben der Beschriftung: Schild oder Link */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "li" | "article";
  tone?: "quiet" | "accent";
  /** Ebene der Überschrift: 2 direkt unter der Seitenüberschrift, 3 innerhalb eines Abschnitts */
  level?: 2 | 3;
}) {
  const Label = level === 2 ? "h2" : "h3";
  return (
    <Reveal as={as} className={`${styles.card} ${tone === "quiet" ? styles.cardQuiet : ""} ${tone === "accent" ? styles.cardAccent : ""} ${className}`}>
      {label || aside ? (
        <div className={styles.cardTop}>
          {label ? <Label className={styles.cardLabel}>{label}</Label> : <span />}
          {aside}
        </div>
      ) : null}
      {children}
    </Reveal>
  );
}

/** kleiner Link „mehr“ in einer Karte */
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles.more}>
      {children}
      <ArrowRight aria-hidden="true" strokeWidth={2} />
    </Link>
  );
}

const TREND_ICON: Record<Trend, LucideIcon> = {
  up: ArrowUpRight,
  down: ArrowDownRight,
  flat: Minus,
  new: Sparkles,
  none: Minus,
};

/**
 * Vergleich mit dem Zeitraum davor als Schild: „+12 %“ mit Pfeil. Für Vorleseprogramme steht der
 * ganze Satz da (`text`), der Pfeil ist Zierde.
 */
export function Delta({ trend, percent, lang, text, newLabel }: { trend: Trend; percent: number | null; lang: Lang; text: string; newLabel: string }) {
  if (trend === "none") return null;
  const Icon = TREND_ICON[trend];
  const shown = trend === "new" ? newLabel : formatChange(trend, percent, lang);
  return (
    <span className={styles.delta} data-trend={trend}>
      <Icon aria-hidden="true" strokeWidth={2.25} />
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** Schild mit Statusfarbe (grün / gelb / rot / neutral) – die Aussage steht immer auch als Text da. */
export function Pill({ tone, children, dot = false }: { tone: Tone | "dark"; children: ReactNode; dot?: boolean }) {
  return (
    <span className={styles.pill} data-tone={tone}>
      {dot ? <span className={styles.pillDot} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** ruhiger Hinweis in einer Zeile (z. B. „bez posjetilaca iz EU“) */
export function Note({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <p className={styles.note}>
      <Icon aria-hidden="true" strokeWidth={1.75} />
      <span>{children}</span>
    </p>
  );
}

/** leerer Zustand innerhalb einer Karte: ehrlich sagen, dass es (noch) nichts gibt – nie eine 0 zeigen */
export function Empty({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden="true">
        <Icon strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <p className="font-semibold leading-snug text-site-fg-1">{title}</p>
        {text ? <p className="mt-1 text-site-small text-site-fg-2">{text}</p> : null}
      </div>
    </div>
  );
}

/**
 * Daten gerade nicht erreichbar (429, 5xx, Zeitlimit): neutrale Meldung mit „später erneut“. Keine
 * technischen Angaben, keine Zahlen.
 */
export async function Unavailable({ retryHref, headingLevel = 2 }: { retryHref: string; headingLevel?: 1 | 2 }) {
  const t = await getTranslations("readCommon.unavailable");
  return (
    <div className="max-w-[720px]">
      <StateCard icon={CloudOff} headingLevel={headingLevel} title={t("title")} text={t("text")}>
        <a href={retryHref} className={buttonClasses("secondary", "md")}>
          {t("retry")}
        </a>
      </StateCard>
    </div>
  );
}

/** dasselbe für einen einzelnen Teil einer Seite, der Rest bleibt stehen */
export async function PartUnavailable() {
  const t = await getTranslations("readCommon.unavailable");
  return <Empty icon={CloudOff} title={t("partTitle")} text={t("partText")} />;
}
