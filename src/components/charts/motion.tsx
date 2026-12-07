"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

/**
 * Zustand einer bewegten Karte:
 *  - "final": Endzustand – so steht es im HTML (ohne JavaScript, bei „Bewegung reduzieren“, und wenn
 *             die Karte beim Laden der Seite schon im Bild war: nichts springt zurück).
 *  - "hold":  wartet am Anfang (Balken 0, Linie verdeckt, Zahl 0) – die Karte wurde noch nicht gesehen.
 *  - "go":    läuft in den Endzustand (CSS im Modul, Zahlen über CountUp).
 *
 * Die Diagramme selbst zeichnen sich über CSS-Animationen, die beim Erscheinen von allein laufen –
 * auch ohne JavaScript. "hold" hält sie nur an, bis die Karte wirklich zu sehen ist.
 */
export type Phase = "final" | "hold" | "go";

export const PhaseContext = createContext<Phase>("final");

export function usePhase(): Phase {
  return useContext(PhaseContext);
}

const subscribe = () => () => {};

/** true nur beim ersten Zeichnen einer Seite, die fertig vom Server kam (Hydrieren). */
function useFromServer(): boolean {
  const hydrating = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  const first = useRef<boolean | null>(null);
  if (first.current === null) first.current = hydrating;
  return first.current;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Rahmen einer Karte mit Bewegung. Startet die Bewegung, sobald die Karte zu sehen ist:
 *  - Seite kam vom Server und die Karte ist schon im Bild → bleibt stehen (kein Zurückspringen).
 *  - Karte liegt weiter unten → wartet und läuft an, wenn sie ins Bild kommt.
 *  - Seitenwechsel im Panel (die Karte entsteht im Browser) → läuft sofort an.
 * Mit „Bewegung reduzieren“ steht immer alles sofort im Endzustand.
 */
export function Reveal({
  as: Tag = "div",
  className,
  children,
  ...rest
}: {
  as?: "div" | "section" | "li" | "article";
  className?: string;
  children: ReactNode;
  id?: string;
  "aria-labelledby"?: string;
  "aria-label"?: string;
  role?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const fromServer = useFromServer();
  const [phase, setPhase] = useState<Phase>("final");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const visible = () => {
      const rect = el.getBoundingClientRect();
      return rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0;
    };
    if ((fromServer && visible()) || typeof IntersectionObserver === "undefined") return;

    setPhase("hold");
    let frame = 0;
    let observer: IntersectionObserver | null = null;
    const go = () => setPhase("go");
    if (visible()) {
      // zwei Bilder Abstand: der Anfangszustand muss einmal gezeichnet sein, sonst läuft nichts an
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(go);
      });
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            go();
            observer?.disconnect();
          }
        },
        { threshold: 0.12 },
      );
      observer.observe(el);
    }
    // Beim Drucken soll nichts im Anfangszustand hängen bleiben.
    window.addEventListener("beforeprint", go);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("beforeprint", go);
    };
  }, [fromServer]);

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        ref.current = node;
      }}
      data-phase={phase === "hold" ? "hold" : undefined}
      className={className}
      {...rest}
    >
      <PhaseContext.Provider value={phase}>{children}</PhaseContext.Provider>
    </Tag>
  );
}
