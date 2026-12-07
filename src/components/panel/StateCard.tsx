import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Ruhige Karte für leere Zustände, Störungen und Platzhalter. */
export function StateCard({
  icon: Icon,
  badge,
  title,
  text,
  children,
  headingLevel = 2,
}: {
  icon: LucideIcon;
  badge?: string;
  title: string;
  text: string;
  children?: ReactNode;
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="site-card flex flex-col items-start p-6 sm:p-9">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-site-ink-3 text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)]">
        <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
      </span>
      {badge ? (
        <p className="site-chip mt-5" data-tone="accent">
          {badge}
        </p>
      ) : null}
      <Heading className={`${badge ? "mt-3" : "mt-5"} text-site-tile text-site-fg-1`}>{title}</Heading>
      <p className="mt-2 max-w-[52ch] text-site-body text-site-fg-2">{text}</p>
      {children ? <div className="mt-6">{children}</div> : null}
    </div>
  );
}
