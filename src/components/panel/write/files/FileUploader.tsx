"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, CircleAlert, RotateCw, Upload, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { FileGlyph } from "../FileGlyph";
import { decimalMark, formatBytes } from "../format";
import { FILE_ACCEPT, FILE_CATEGORIES, type FileCategoryId } from "../rules";
import { canRetryUpload, useUploadQueue, type UploadEntry } from "../useUploadQueue";

/**
 * Hochladen im Bereich „Fajlovi“: Ziehen und Ablegen oder Knopf, mehrere Dateien nacheinander,
 * Projekt und Art wählbar. Typ und Größe werden schon im Browser geprüft; jede Datei zeigt ihren
 * Fortschritt bzw. ihren Fehler. Nach jeder hochgeladenen Datei lädt die Liste darunter neu.
 */
export function FileUploader({
  projects,
  defaultProjectId,
}: {
  projects: Array<{ id: string; name: string }>;
  defaultProjectId: string | null;
}) {
  const t = useTranslations("files");
  const common = useTranslations("writeCommon");
  const mark = decimalMark(useLocale());
  const router = useRouter();
  const titleId = useId();
  const projectId = useId();
  const categoryId = useId();
  const [project, setProject] = useState(defaultProjectId ?? "");
  const [category, setCategory] = useState<FileCategoryId>("material");
  const [active, setActive] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const depth = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const queue = useUploadQueue({ onUploaded: () => router.refresh() });

  const add = (files: File[]) => {
    if (files.length === 0) return;
    queue.add(files, { projectId: project || null, category });
  };

  // Ist die Schlange leer gelaufen, sagt eine Zeile, wie viele Dateien angekommen sind.
  const wasBusy = useRef(false);
  const doneCount = queue.entries.filter((e) => e.status === "done").length;
  useEffect(() => {
    if (wasBusy.current && !queue.busy && doneCount > 0) setAnnouncement(t("upload.allDone", { count: doneCount }));
    wasBusy.current = queue.busy;
  }, [doneCount, queue.busy, t]);

  const hasFiles = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes("Files");
  const finished = queue.entries.some((e) => e.status === "done" || e.status === "failed");

  return (
    <section aria-labelledby={titleId} className="site-card p-5 sm:p-7">
      <h2 id={titleId} className="text-site-tile text-site-fg-1">
        {t("upload.title")}
      </h2>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={projectId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
            {t("upload.project")}
          </label>
          <div className="relative">
            <select
              id={projectId}
              value={project}
              onChange={(event) => setProject(event.target.value)}
              className="site-input appearance-none pr-11"
            >
              <option value="">{common("noProject")}</option>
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
        </div>
        <div>
          <label htmlFor={categoryId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
            {t("upload.category")}
          </label>
          <div className="relative">
            <select
              id={categoryId}
              value={category}
              onChange={(event) => setCategory(event.target.value as FileCategoryId)}
              className="site-input appearance-none pr-11"
            >
              {FILE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`category.${c}`)}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-site-fg-2"
              strokeWidth={2}
            />
          </div>
        </div>
      </div>

      <div
        data-dropzone=""
        data-active={active ? "" : undefined}
        onDragEnter={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          depth.current += 1;
          setActive(true);
        }}
        onDragOver={(event) => {
          if (hasFiles(event)) event.preventDefault();
        }}
        onDragLeave={(event) => {
          if (!hasFiles(event)) return;
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setActive(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          depth.current = 0;
          setActive(false);
          add(Array.from(event.dataTransfer.files));
        }}
        className="mt-4 flex flex-col items-center rounded-site-tile border-2 border-dashed border-site-line-strong bg-site-ink-3 px-4 py-7 text-center transition-colors duration-200 data-[active]:border-site-accent-text data-[active]:bg-site-peach sm:py-9"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-site-ink-2 text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)]">
          <Upload aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <p className="mt-3 text-[1.0625rem] font-semibold text-site-fg-1 [@media(pointer:coarse)]:hidden">
          {active ? t("upload.dropActive") : t("upload.drop")}
        </p>
        <p className="mt-0.5 text-site-small text-site-fg-2 [@media(pointer:coarse)]:hidden">{t("upload.or")}</p>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={buttonClasses("secondary", "md", "mt-3 bg-site-ink-2")}
        >
          {t("upload.choose")}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={FILE_ACCEPT}
          data-file-input=""
          onChange={(event) => {
            add(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <p className="mt-4 max-w-[62ch] text-balance text-site-caption text-site-fg-2">{t("upload.hint")}</p>
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>

      {queue.entries.length > 0 ? (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3">
            <p className="site-label">
              {t("upload.summary", { done: String(doneCount), total: String(queue.entries.length) })}
            </p>
            {finished ? (
              <button
                type="button"
                onClick={() => queue.clear()}
                className="min-h-11 rounded-md text-site-small font-semibold text-site-accent-text underline-offset-4 hover:text-site-fg-1 hover:underline"
              >
                {t("upload.clear")}
              </button>
            ) : null}
          </div>
          <ul aria-label={t("upload.queueLabel")} className="mt-1 divide-y divide-site-line">
            {queue.entries.map((entry) => (
              <QueueRow
                key={entry.localId}
                entry={entry}
                mark={mark}
                onRemove={() => queue.remove(entry.localId)}
                onRetry={() => queue.retry(entry.localId)}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** Eine Zeile der Warteschlange: Name, Fortschritt bzw. Fehler, „erneut“ und „entfernen“ – auch für die Anhänge in „Dodaci“. */
export function QueueRow({
  entry,
  mark,
  onRemove,
  onRetry,
}: {
  entry: UploadEntry;
  mark: "," | ".";
  onRemove: () => void;
  onRetry: () => void;
}) {
  const t = useTranslations("files.upload");
  const failed = entry.status === "failed";
  const reason =
    entry.problem === "tooLarge"
      ? t("errors.tooLarge")
      : entry.problem === "type"
        ? t("errors.type")
        : entry.problem === "mismatch"
          ? t("errors.mismatch")
          : entry.problem === "empty"
            ? t("errors.empty")
            : entry.problem === "project"
              ? t("errors.project")
              : t("errors.failed");
  return (
    <li data-upload-status={entry.status} className="flex items-start gap-3 py-3">
      <span
        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          failed
            ? "bg-[color-mix(in_srgb,var(--color-site-danger)_9%,var(--color-site-ink-2))] text-site-danger"
            : "bg-site-ink-3 text-site-fg-2"
        }`}
      >
        {failed ? (
          <CircleAlert aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
        ) : entry.status === "done" ? (
          <Check aria-hidden="true" className="h-5 w-5 text-site-fg-1" strokeWidth={2} />
        ) : (
          <FileGlyph name={entry.name} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-all text-[0.9375rem] font-semibold leading-snug text-site-fg-1">{entry.name}</p>
        {entry.status === "uploading" ? (
          <div className="mt-2 flex items-center gap-3">
            <progress
              className="site-progress"
              max={100}
              value={entry.percent}
              aria-label={t("uploading", { percent: String(entry.percent) })}
            />
            <span aria-hidden="true" className="shrink-0 text-site-small tabular-nums text-site-fg-2">
              {entry.percent} %
            </span>
          </div>
        ) : (
          <p className={`mt-0.5 text-site-small ${failed ? "font-medium text-site-danger" : "text-site-fg-2"}`}>
            {failed
              ? reason
              : entry.status === "waiting"
                ? `${formatBytes(entry.size, mark)} · ${t("waiting")}`
                : `${formatBytes(entry.size, mark)} · ${t("done")}`}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {canRetryUpload(entry) ? (
          <button
            type="button"
            onClick={onRetry}
            aria-label={t("retry", { name: entry.name })}
            className="flex h-11 w-11 items-center justify-center rounded-full text-site-fg-2 hover:bg-site-ink-1 hover:text-site-fg-1"
          >
            <RotateCw aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("remove", { name: entry.name })}
          className="flex h-11 w-11 items-center justify-center rounded-full text-site-fg-2 hover:bg-site-ink-1 hover:text-site-fg-1"
        >
          <X aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      </div>
    </li>
  );
}
