import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "lg";

const BASE =
  "relative inline-flex items-center justify-center gap-2 rounded-full transition-[background-color,color,box-shadow,transform] duration-300 ease-site-hover disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-70 active:scale-[0.98] motion-reduce:active:scale-100";

const VARIANT: Record<Variant, string> = {
  // dunkler Text auf Orange (6,6 : 1) – nie weiß
  primary: "bg-site-accent text-site-on-accent font-semibold shadow-site-cta hover:bg-site-accent-hover",
  secondary:
    "bg-transparent text-site-fg-1 font-semibold shadow-[inset_0_0_0_1.5px_var(--color-site-fg-1)] hover:bg-site-fg-1 hover:text-site-ink-0",
  ghost: "rounded-md text-site-accent-text font-semibold hover:text-site-fg-1",
};

const SIZE: Record<Size, string> = {
  md: "min-h-11 px-5 py-[9px] text-site-small",
  lg: "min-h-12 px-[22px] py-3 text-site-body",
};

/** Pille wie auf der Website (Button.tsx dort): primary = Orange, secondary = Umriss, ghost = Textlink. */
export function buttonClasses(variant: Variant = "primary", size: Size = "md", extra = ""): string {
  const sizing = variant === "ghost" ? "min-h-11 text-site-small" : SIZE[size];
  return `${BASE} ${VARIANT[variant]} ${sizing} ${extra}`.trim();
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...rest} />;
}
