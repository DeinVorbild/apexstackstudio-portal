import type { ReactNode } from "react";

/** Kopf einer Seite: Kunde, Name des Bereichs, ein Satz dazu – wie auf der Startseite. */
export function PageHeader({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <header>
      {eyebrow ? <p className="text-site-small font-semibold text-site-accent-text">{eyebrow}</p> : null}
      <h1 className="mt-1 text-site-headline text-site-fg-1">{title}</h1>
      {lead ? <p className="mt-3 max-w-[56ch] text-site-intro text-site-fg-2">{lead}</p> : null}
      {children}
    </header>
  );
}

/** Überschrift eines Abschnitts innerhalb einer Seite. */
export function SectionTitle({ id, children, aside }: { id: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-site-fg-1">
        {children}
      </h2>
      {aside ? <p className="text-site-small text-site-fg-2">{aside}</p> : null}
    </div>
  );
}
