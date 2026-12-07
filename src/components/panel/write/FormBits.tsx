"use client";

import { useId, useRef, type ReactNode } from "react";
import { ChevronDown, CircleAlert, Paperclip } from "lucide-react";
import { useLocale } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { QueueRow } from "./files/FileUploader";
import { decimalMark } from "./format";
import { FILE_ACCEPT } from "./rules";
import type { useUploadQueue } from "./useUploadQueue";

/**
 * Gemeinsame Teile der Formulare „Dodaci“ und „Prijava greške“: Projektwahl, Anhänge, Fehlerzeile.
 * Texte kommen vom Formular, das sie benutzt.
 */

/** Fehlerzeile unter einem Feld */
export function FieldError({ text, flush = false }: { text: string; flush?: boolean }) {
  return (
    <p role="alert" className={`flex items-start gap-1.5 text-site-small font-medium text-site-danger ${flush ? "" : "mt-2"}`}>
      <CircleAlert aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={2} />
      <span>{text}</span>
    </p>
  );
}

/** Auswahl des Projekts – nur nötig, wenn der Kunde mehrere hat. */
export function ProjectSelect({
  projects,
  value,
  onChange,
  label,
  hint,
}: {
  projects: Array<{ id: string; name: string }>;
  value: string;
  onChange: (id: string) => void;
  label: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="max-w-[440px]">
      <label htmlFor={id} className="mb-2 block text-site-small font-semibold text-site-fg-1">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          data-project-select=""
          className="site-input appearance-none pr-11"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-site-fg-2"
          strokeWidth={2}
        />
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-2 text-site-small text-site-fg-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Eigene Bilder und Dateien anhängen: Knopf, Hinweis zu Typen und Größe, darunter die Warteschlange
 * mit Fortschritt bzw. Fehler je Datei (dieselben Bausteine wie im Bereich „Fajlovi“). Die Dateien
 * gehen sofort hoch; gesendet wird das Formular erst, wenn alle fertig sind.
 */
export function AttachmentPicker({
  queue,
  label,
  optional,
  addLabel,
  hint,
  listLabel,
  error,
  onAdd,
  onRemove,
}: {
  queue: ReturnType<typeof useUploadQueue>;
  label: string;
  /** Zusatz hinter dem Namen des Feldes, z. B. „nije obavezno“ */
  optional: string;
  addLabel: string;
  hint: string;
  listLabel: string;
  error?: ReactNode;
  onAdd: (files: File[]) => void;
  onRemove?: () => void;
}) {
  const id = useId();
  const mark = decimalMark(useLocale());
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <p id={id} className="mb-2 flex flex-wrap items-baseline gap-x-2 text-site-small font-semibold text-site-fg-1">
        <span>{label}</span>
        <span className="font-normal text-site-fg-3">({optional})</span>
      </p>
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-describedby={`${id}-hint`}
        className={buttonClasses("secondary", "md", "w-full sm:w-auto")}
      >
        <Paperclip aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        {addLabel}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={FILE_ACCEPT}
        data-attachment-input=""
        onChange={(event) => {
          onAdd(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <p id={`${id}-hint`} className="mt-2 max-w-[62ch] text-site-caption text-site-fg-2">
        {hint}
      </p>
      {queue.entries.length > 0 ? (
        <ul aria-label={listLabel} className="mt-2 divide-y divide-site-line">
          {queue.entries.map((entry) => (
            <QueueRow
              key={entry.localId}
              entry={entry}
              mark={mark}
              onRemove={() => {
                queue.remove(entry.localId);
                onRemove?.();
              }}
              onRetry={() => queue.retry(entry.localId)}
            />
          ))}
        </ul>
      ) : null}
      {error}
    </div>
  );
}
