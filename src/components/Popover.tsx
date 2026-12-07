"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Aufklapp-Fläche auf Basis von <details>: lässt sich mit Maus, Tastatur und auch ohne
 * JavaScript öffnen. Mit JavaScript schließt sie zusätzlich bei Escape (Fokus zurück auf den
 * Knopf), bei einem Klick daneben und wenn der Fokus sie verlässt.
 */
export function Popover({
  label,
  button,
  buttonClassName = "",
  children,
}: {
  /** zugänglicher Name des Knopfs */
  label: string;
  button: ReactNode;
  buttonClassName?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const close = () => {
      details.open = false;
    };
    const onPointer = (event: PointerEvent) => {
      if (details.open && !details.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open) return;
      close();
      details.querySelector<HTMLElement>("summary")?.focus();
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (details.open && next && !details.contains(next)) close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    details.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      details.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <details ref={ref} className="group/pop relative">
      <summary
        aria-label={label}
        className={`flex cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden ${buttonClassName}`}
      >
        {button}
      </summary>
      <div className="site-popover">{children}</div>
    </details>
  );
}
