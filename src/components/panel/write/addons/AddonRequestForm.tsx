"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { apiCall, goToLogin, type ApiFailure } from "../client-api";
import { AttachmentPicker, FieldError, ProjectSelect } from "../FormBits";
import { useNotice } from "../Notice";
import {
  REQUEST_FILES_MAX,
  REQUEST_ITEMS_MAX,
  REQUEST_NOTE_MAX,
  newIdempotencyKey,
  normalizeChatText,
} from "../rules";
import { useUploadQueue } from "../useUploadQueue";
import { AddonArt } from "./AddonArt";
import { addonAllowed, addonsFor, noteRequired, type AddonCode, type ProjectKind } from "./catalog";

export interface AddonProject {
  id: string;
  name: string;
  /** Website, App oder unbekannt (dann zeigt der Katalog alles) */
  kind: ProjectKind;
}

type Problem = { where: "items" | "note" | "files" | "form"; text: string };

/**
 * „Dodaci i izmjene“: Projekt wählen (bei mehreren), im Katalog antippen, was gewünscht ist
 * (mehrere möglich), kurz beschreiben, eigene Bilder anhängen, absenden. Preise stehen hier
 * bewusst nicht – den Preis nennt das Angebot.
 *
 * Doppelter Klick oder erneuter Versuch nach einer Störung legt keine zweite Anfrage an: Solange
 * sich am Entwurf nichts ändert, geht derselbe Idempotency-Key mit.
 */
export function AddonRequestForm({ projects }: { projects: AddonProject[] }) {
  const t = useTranslations("addons");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const catalogTitleId = useId();
  const formTitleId = useId();
  const noteId = useId();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [selected, setSelected] = useState<AddonCode[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const running = useRef(false);
  /** Schlüssel des letzten Versuchs – gilt weiter, solange der Entwurf derselbe ist */
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const queue = useUploadQueue();

  const project = projects.find((p) => p.id === projectId) ?? projects[0];
  const entries = addonsFor(project?.kind ?? "any");
  const needNote = noteRequired(selected);
  const clearProblem = (where: Problem["where"]) => setProblem((now) => (now && (now.where === where || now.where === "form") ? null : now));

  const chooseProject = (id: string) => {
    setProjectId(id);
    const kind = projects.find((p) => p.id === id)?.kind ?? "any";
    // was zum neuen Projekt nicht passt, fällt aus der Auswahl
    setSelected((now) => now.filter((code) => addonAllowed(code, kind)));
    setProblem(null);
  };

  const toggle = (code: AddonCode) => {
    if (selected.includes(code)) {
      setSelected(selected.filter((c) => c !== code));
      clearProblem("items");
      return;
    }
    if (selected.length >= REQUEST_ITEMS_MAX) {
      setProblem({ where: "items", text: t("form.errors.tooManyItems", { max: REQUEST_ITEMS_MAX }) });
      return;
    }
    setSelected([...selected, code]);
    clearProblem("items");
  };

  const addFiles = (files: File[]) => {
    if (files.length === 0 || !project) return;
    const room = REQUEST_FILES_MAX - queue.entries.length;
    if (files.length > room) setProblem({ where: "files", text: t("form.errors.tooManyFiles", { max: REQUEST_FILES_MAX }) });
    else clearProblem("files");
    // Anhänge sind Material des Kunden und gehören zum gewählten Projekt
    if (room > 0) queue.add(files.slice(0, room), { projectId: project.id, category: "material" });
  };

  const explain = (failure: ApiFailure): Problem => {
    if (failure.problem === "notFound") return { where: "form", text: t("form.errors.gone") };
    if (failure.problem === "invalid") {
      const fields = failure.fields ?? {};
      if (fields.items) {
        return fields.items === "too_many"
          ? { where: "items", text: t("form.errors.tooManyItems", { max: REQUEST_ITEMS_MAX }) }
          : { where: "items", text: t("form.errors.items") };
      }
      if (fields.note) {
        return fields.note === "too_long"
          ? { where: "note", text: t("form.errors.noteTooLong", { max: REQUEST_NOTE_MAX }) }
          : { where: "note", text: t("form.errors.noteRequired") };
      }
      if (fields.fileIds === "too_many") return { where: "files", text: t("form.errors.tooManyFiles", { max: REQUEST_FILES_MAX }) };
      if (fields.fileIds || fields.projectId) return { where: "form", text: t("form.errors.gone") };
      return { where: "form", text: common("errors.invalid") };
    }
    return {
      where: "form",
      text: common(
        failure.problem === "network"
          ? "errors.network"
          : failure.problem === "rateLimited"
            ? "errors.rateLimited"
            : failure.problem === "forbidden"
              ? "errors.forbidden"
              : "errors.unavailable",
      ),
    };
  };

  const submit = async () => {
    if (running.current || !project) return; // ein zweiter Klick löst nichts mehr aus
    if (selected.length === 0) {
      setProblem({ where: "items", text: t("form.errors.items") });
      return;
    }
    const text = normalizeChatText(note);
    if (text.length > REQUEST_NOTE_MAX) {
      setProblem({ where: "note", text: t("form.errors.noteTooLong", { max: REQUEST_NOTE_MAX }) });
      noteField.current?.focus();
      return;
    }
    if (needNote && text.length === 0) {
      setProblem({ where: "note", text: t("form.errors.noteRequired") });
      noteField.current?.focus();
      return;
    }
    if (queue.busy) {
      setProblem({ where: "files", text: t("form.errors.waitUploads") });
      return;
    }
    if (queue.entries.some((e) => e.status === "failed")) {
      setProblem({ where: "files", text: t("form.errors.fixUploads") });
      return;
    }
    const fileIds = queue.entries.flatMap((e) => (e.status === "done" && e.uploaded ? [e.uploaded.id] : []));
    const payload = {
      projectId: project.id,
      codes: selected,
      ...(text ? { note: text } : {}),
      ...(fileIds.length ? { fileIds } : {}),
    };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newIdempotencyKey() };

    running.current = true;
    setBusy(true);
    setProblem(null);
    const result = await apiCall<{ id: string }>("/api/requests", { json: payload, idempotencyKey: attempt.current.key });
    running.current = false;
    setBusy(false);

    if (result.ok) {
      attempt.current = null;
      setSelected([]);
      setNote("");
      queue.reset();
      notice({ tone: "success", text: t("form.sent") });
      router.refresh();
    } else if (result.problem === "unauthorized") {
      goToLogin();
    } else {
      const next = explain(result);
      setProblem(next);
      if (next.where === "note") noteField.current?.focus();
    }
  };

  if (!project) return null;

  return (
    <form
      noValidate
      data-addon-form=""
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {projects.length > 1 ? (
        <ProjectSelect projects={projects} value={project.id} onChange={chooseProject} label={t("project.label")} hint={t("project.hint")} />
      ) : null}

      <section aria-labelledby={catalogTitleId} className={projects.length > 1 ? "mt-8" : undefined}>
        <h2 id={catalogTitleId} className="text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-site-fg-1">
          {t("catalog.title")}
        </h2>
        <p className="mt-1.5 max-w-[60ch] text-site-small text-site-fg-2">{t("catalog.lead")}</p>

        <div role="group" aria-label={t("catalog.groupLabel")}>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
          {entries.map((entry) => {
            const on = selected.includes(entry.code);
            return (
              <li key={entry.code} className="flex min-w-0">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(entry.code)}
                  data-addon={entry.code}
                  className="group relative flex w-full min-w-0 flex-col overflow-hidden rounded-site-tile bg-site-ink-2 text-left shadow-[0_0_0_1px_var(--color-site-line)] transition-[box-shadow,background-color] duration-200 ease-site-hover hover:shadow-[0_0_0_1px_var(--color-site-line-strong)] aria-pressed:bg-[color-mix(in_srgb,var(--color-site-peach)_42%,var(--color-site-ink-2))] aria-pressed:shadow-[0_0_0_2px_var(--color-site-accent-text)]"
                >
                  <span className="block bg-site-ink-3 px-2 pb-1 pt-4 transition-colors duration-200 group-aria-pressed:bg-site-peach sm:px-3 sm:pt-5">
                    <AddonArt code={entry.code} />
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-site-ink-2 text-transparent shadow-[inset_0_0_0_1.5px_var(--color-site-line-strong)] transition-colors duration-200 group-aria-pressed:bg-site-accent group-aria-pressed:text-site-on-accent group-aria-pressed:shadow-none sm:right-2.5 sm:top-2.5 sm:h-6 sm:w-6"
                  >
                    <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" strokeWidth={3} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col px-3 pb-3.5 pt-3 sm:px-4 sm:pb-4">
                    <span className="hyphens-auto text-[0.9375rem] font-semibold leading-snug text-site-fg-1 [overflow-wrap:anywhere]">
                      {t(`catalog.${entry.code}.title`)}
                    </span>
                    {entry.hint ? (
                      <span className="mt-1.5 self-start rounded-full bg-site-ink-3 px-2 py-0.5 text-site-caption font-semibold text-site-fg-2 shadow-[inset_0_0_0_1px_var(--color-site-line)] group-aria-pressed:bg-site-ink-2">
                        {t(`hint.${entry.hint}`)}
                      </span>
                    ) : null}
                    <span className="mt-1.5 hyphens-auto text-[0.8125rem] leading-[1.4] text-site-fg-2 [overflow-wrap:anywhere]">
                      {t(`catalog.${entry.code}.text`)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        </div>
      </section>

      <section aria-labelledby={formTitleId} className="site-card mt-6 p-5 sm:p-7">
        <h2 id={formTitleId} className="text-site-tile text-site-fg-1">
          {t("form.title")}
        </h2>

        <div className="mt-4">
          <p role="status" className="text-site-small font-semibold text-site-fg-1" data-addon-count={selected.length}>
            {t("catalog.count", { count: selected.length })}
          </p>
          {selected.length > 0 ? (
            <ul aria-label={t("form.selectedLabel")} className="mt-2 flex flex-wrap gap-2">
              {selected.map((code) => (
                <li key={code} className="site-chip max-w-full whitespace-normal" data-tone="accent">
                  {t(`catalog.${code}.title`)}
                </li>
              ))}
            </ul>
          ) : null}
          {problem?.where === "items" ? <FieldError text={problem.text} /> : null}
        </div>

        <div className="mt-6">
          <label htmlFor={noteId} className="mb-2 flex flex-wrap items-baseline gap-x-2 text-site-small font-semibold text-site-fg-1">
            <span>{t("form.noteLabel")}</span>
            <span className={`font-normal ${needNote ? "text-site-accent-text" : "text-site-fg-3"}`}>
              ({needNote ? t("form.required") : t("form.optional")})
            </span>
          </label>
          <textarea
            ref={noteField}
            id={noteId}
            rows={4}
            value={note}
            maxLength={REQUEST_NOTE_MAX}
            required={needNote}
            aria-required={needNote}
            aria-invalid={problem?.where === "note" ? true : undefined}
            aria-describedby={`${noteId}-info`}
            onChange={(event) => {
              setNote(event.target.value);
              clearProblem("note");
            }}
            className="site-input min-h-[112px] resize-y"
          />
          <div id={`${noteId}-info`} className="mt-2 flex items-start justify-between gap-3 text-site-small">
            <div className="min-w-0">
              {problem?.where === "note" ? <FieldError text={problem.text} flush /> : <p className="text-site-fg-2">{t("form.noteHint")}</p>}
            </div>
            <p className={`shrink-0 tabular-nums ${note.length >= REQUEST_NOTE_MAX ? "font-semibold text-site-danger" : "text-site-fg-3"}`}>
              {t("form.counter", { count: String(note.length), max: String(REQUEST_NOTE_MAX) })}
            </p>
          </div>
        </div>

        <div className="mt-6">
          <AttachmentPicker
            queue={queue}
            label={t("form.filesLabel")}
            optional={t("form.optional")}
            addLabel={t("form.filesAdd")}
            hint={t("form.filesHint", { max: REQUEST_FILES_MAX })}
            listLabel={t("form.filesListLabel")}
            error={problem?.where === "files" ? <FieldError text={problem.text} /> : null}
            onAdd={addFiles}
            onRemove={() => clearProblem("files")}
          />
        </div>

        {problem?.where === "form" ? (
          <div role="alert" className="site-alert mt-6">
            <CircleAlert aria-hidden="true" strokeWidth={2} />
            <span>{problem.text}</span>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col gap-4 border-t border-site-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 break-words text-site-small text-site-fg-2">{t("form.for", { project: project.name })}</p>
          <button
            type="submit"
            aria-disabled={busy || undefined}
            className={buttonClasses("primary", "lg", "w-full shrink-0 sm:w-auto")}
            data-addon-submit=""
          >
            {busy ? (
              <>
                <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
                {t("form.sending")}
              </>
            ) : (
              t("form.submit")
            )}
          </button>
        </div>
      </section>
    </form>
  );
}
