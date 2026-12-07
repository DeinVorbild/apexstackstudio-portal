/** Sechseck der Marke (wie auf der Website) mit Wortmarke. Die Wortmarke ist der zugängliche Name. */
export const BRAND = "ApexStackStudio";

export function Logo({ size = "sm" }: { size?: "sm" | "md" }) {
  const mark = size === "md" ? "h-7 w-7" : "h-[22px] w-[22px]";
  const word = size === "md" ? "text-[19px]" : "text-[15px]";
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="5 3.5 22 25" aria-hidden="true" focusable="false" className={`${mark} shrink-0`}>
        <path d="M16 4.5L25.5 10V22L16 27.5L6.5 22V10L16 4.5Z" className="fill-site-accent" />
        <circle cx="16" cy="16" r="3.4" className="fill-site-ink-0" />
      </svg>
      <span className={`${word} font-semibold leading-none tracking-[-0.02em] text-site-fg-1`}>{BRAND}</span>
    </span>
  );
}
