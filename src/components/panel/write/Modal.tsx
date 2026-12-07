"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Rückfrage als natives <dialog>: Der Fokus bleibt im Fenster. Escape oder ein Klick daneben melden
 * „schließen“ (`onDismiss`) – ob wirklich geschlossen wird, entscheidet der Aufrufer über `open`.
 * Solange eine Aktion läuft (`busy`), lässt es sich nicht schließen.
 */
export function Modal({
  open,
  onDismiss,
  title,
  busy = false,
  focus = "title",
  children,
}: {
  open: boolean;
  onDismiss: () => void;
  title: string;
  busy?: boolean;
  /** Wohin der Fokus beim Öffnen geht: auf die Überschrift (Vorgabe) oder auf das erste Feld */
  focus?: "title" | "first";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Fokus auf die Überschrift statt auf den ersten Knopf: Vorleseprogramme beginnen beim Titel,
      // und es erscheint kein Fokusring, den niemand ausgelöst hat. Tab führt von dort durch das Fenster.
      if (focus === "title") heading.current?.focus();
      else dialog.querySelector<HTMLElement>("textarea, input, select")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, focus]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Escape: nicht von selbst schließen, sondern den Aufrufer fragen
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onDismiss();
      }}
      className="m-auto w-[min(calc(100vw-32px),480px)] max-w-none overflow-visible rounded-site-card border-0 bg-transparent p-0 text-site-fg-1 backdrop:bg-[rgb(21_18_15/0.42)] open:animate-[site-pop_0.24s_var(--ease-site-ui)]"
    >
      {open ? (
        <div className="max-h-[calc(100dvh-32px)] overflow-y-auto rounded-site-card bg-site-ink-2 p-6 shadow-[0_0_0_1px_var(--color-site-line),0_30px_80px_-30px_rgb(21_18_15/0.5)] sm:p-8">
          <h2 ref={heading} id={titleId} tabIndex={-1} className="text-site-tile text-site-fg-1">
            {title}
          </h2>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
