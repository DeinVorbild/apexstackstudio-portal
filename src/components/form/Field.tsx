"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className">;

/**
 * Beschriftetes Eingabefeld. Hinweis und Fehlermeldung hängen über aria-describedby am Feld;
 * ein Fehler setzt aria-invalid und färbt den Rahmen.
 */
function FieldFrame({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-site-small font-semibold text-site-fg-1">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="mt-2 text-site-small text-site-fg-2">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-2 flex items-start gap-1.5 text-site-small font-medium text-site-danger">
          <CircleAlert aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={2} />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

export function TextField({
  label,
  hint,
  error,
  ...input
}: InputProps & { label: string; hint?: string; error?: string; name: string }) {
  const id = `${useId()}-${input.name}`;
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        className="site-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...input}
      />
    </FieldFrame>
  );
}

export function PasswordField({
  label,
  hint,
  error,
  ...input
}: InputProps & { label: string; hint?: string; error?: string; name: string }) {
  const t = useTranslations("common");
  const id = `${useId()}-${input.name}`;
  const [visible, setVisible] = useState(false);
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          id={id}
          className="site-input pr-14"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          {...input}
          type={visible ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-label={visible ? t("hidePassword") : t("showPassword")}
          className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-site-fg-2 transition-colors duration-200 hover:text-site-fg-1"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
          ) : (
            <Eye aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </FieldFrame>
  );
}
