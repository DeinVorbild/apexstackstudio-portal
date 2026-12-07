"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";
import { apiCall, goToLogin, type ApiFailure } from "../client-api";
import { AttachmentPicker, FieldError, ProjectSelect } from "../FormBits";
import { useNotice } from "../Notice";
import {
  ISSUE_FILES_MAX,
  ISSUE_SEVERITIES,
  ISSUE_TEXT_MAX,
  ISSUE_TEXT_MIN,
  ISSUE_TITLE_MAX,
  ISSUE_TITLE_MIN,
  ISSUE_WHERE_MAX,
  newIdempotencyKey,
  normalizeChatText,
  normalizeLine,
  type IssueSeverityId,
} from "../rules";
import { useUploadQueue } from "../useUploadQueue";

type Field = "title" | "description" | "where" | "severity" | "files" | "form";
type Problem = { where: Field; text: string };

/**
 * „Prijava greške“: Projekt wählen (bei mehreren), kurzer Titel, was passiert und was erwartet
 * wurde, wo es auftritt (freiwillig), wie sehr es stört, Screenshots anhängen, absenden.
 * Zu einer Fehlermeldung gibt es kein Angebot und keine Rechnung – davon steht hier nichts.
 *
 * Doppelter Klick oder erneuter Versuch nach einer Störung legt keine zweite Meldung an: Solange
 * sich am Entwurf nichts ändert, geht derselbe Idempotency-Key mit.
 */
export function IssueForm({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const t = useTranslations("issues.form");
  const common = useTranslations("writeCommon");
  const router = useRouter();
  const notice = useNotice();
  const formTitleId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const whereId = useId();
  const severityName = useId();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [where, setWhere] = useState("");
  // die Mitte ist vorgewählt: „blokira rad“ soll eine bewusste Angabe sein
  const [severity, setSeverity] = useState<IssueSeverityId>("annoying");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const running = useRef(false);
  /** Schlüssel des letzten Versuchs – gilt weiter, solange der Entwurf derselbe ist */
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const descriptionField = useRef<HTMLTextAreaElement>(null);
  const whereField = useRef<HTMLInputElement>(null);
  const queue = useUploadQueue();

  const project = projects.find((p) => p.id === projectId) ?? projects[0];
  const clearProblem = (field: Field) => setProblem((now) => (now && (now.where === field || now.where === "form") ? null : now));

  const fail = (next: Problem) => {
    setProblem(next);
    if (next.where === "title") titleField.current?.focus();
    if (next.where === "description") descriptionField.current?.focus();
    if (next.where === "where") whereField.current?.focus();
  };

  const addFiles = (files: File[]) => {
    if (files.length === 0 || !project) return;
    const room = ISSUE_FILES_MAX - queue.entries.length;
    if (files.length > room) setProblem({ where: "files", text: t("errors.tooManyFiles", { max: ISSUE_FILES_MAX }) });
    else clearProblem("files");
    // Screenshots sind Material des Kunden und gehören zum gewählten Projekt
    if (room > 0) queue.add(files.slice(0, room), { projectId: project.id, category: "material" });
  };

  const explain = (failure: ApiFailure): Problem => {
    if (failure.problem === "notFound") return { where: "form", text: t("errors.gone") };
    if (failure.problem === "invalid") {
      const fields = failure.fields ?? {};
      if (fields.title) return { where: "title", text: fields.title === "too_long" ? t("errors.titleLong", { max: ISSUE_TITLE_MAX }) : t("errors.titleShort") };
      if (fields.description) {
        return {
          where: "description",
          text: fields.description === "too_long" ? t("errors.descriptionLong", { max: ISSUE_TEXT_MAX }) : t("errors.descriptionShort"),
        };
      }
      if (fields.where) return { where: "where", text: t("errors.whereLong", { max: ISSUE_WHERE_MAX }) };
      if (fields.severity) return { where: "severity", text: t("errors.severity") };
      if (fields.fileIds === "too_many") return { where: "files", text: t("errors.tooManyFiles", { max: ISSUE_FILES_MAX }) };
      if (fields.fileIds || fields.projectId) return { where: "form", text: t("errors.gone") };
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
    const cleanTitle = normalizeLine(title);
    if (cleanTitle.length < ISSUE_TITLE_MIN) return fail({ where: "title", text: t("errors.titleShort") });
    if (cleanTitle.length > ISSUE_TITLE_MAX) return fail({ where: "title", text: t("errors.titleLong", { max: ISSUE_TITLE_MAX }) });
    const text = normalizeChatText(description);
    if (text.length < ISSUE_TEXT_MIN) return fail({ where: "description", text: t("errors.descriptionShort") });
    if (text.length > ISSUE_TEXT_MAX) return fail({ where: "description", text: t("errors.descriptionLong", { max: ISSUE_TEXT_MAX }) });
    const place = normalizeLine(where);
    if (place.length > ISSUE_WHERE_MAX) return fail({ where: "where", text: t("errors.whereLong", { max: ISSUE_WHERE_MAX }) });
    if (queue.busy) return fail({ where: "files", text: t("errors.waitUploads") });
    if (queue.entries.some((e) => e.status === "failed")) return fail({ where: "files", text: t("errors.fixUploads") });

    const fileIds = queue.entries.flatMap((e) => (e.status === "done" && e.uploaded ? [e.uploaded.id] : []));
    const payload = {
      projectId: project.id,
      title: cleanTitle,
      description: text,
      severity,
      ...(place ? { where: place } : {}),
      ...(fileIds.length ? { fileIds } : {}),
    };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newIdempotencyKey() };

    running.current = true;
    setBusy(true);
    setProblem(null);
    const result = await apiCall<{ id: string }>("/api/issues", { json: payload, idempotencyKey: attempt.current.key });
    running.current = false;
    setBusy(false);

    if (result.ok) {
      attempt.current = null;
      setTitle("");
      setDescription("");
      setWhere("");
      setSeverity("annoying");
      queue.reset();
      notice({ tone: "success", text: t("sent") });
      router.refresh();
    } else if (result.problem === "unauthorized") {
      goToLogin();
    } else {
      fail(explain(result));
    }
  };

  if (!project) return null;

  return (
    <form
      noValidate
      data-issue-form=""
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <section aria-labelledby={formTitleId} className="site-card p-5 sm:p-7">
        <h2 id={formTitleId} className="text-site-tile text-site-fg-1">
          {t("title")}
        </h2>

        {projects.length > 1 ? (
          <div className="mt-5">
            <ProjectSelect projects={projects} value={project.id} onChange={setProjectId} label={t("project")} />
          </div>
        ) : null}

        <div className="mt-5">
          <label htmlFor={titleId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
            {t("titleLabel")}
          </label>
          <input
            ref={titleField}
            id={titleId}
            type="text"
            value={title}
            maxLength={ISSUE_TITLE_MAX}
            required
            autoComplete="off"
            aria-required="true"
            aria-invalid={problem?.where === "title" ? true : undefined}
            aria-describedby={problem?.where === "title" ? `${titleId}-error` : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              clearProblem("title");
            }}
            className="site-input"
            data-issue-title=""
          />
          {problem?.where === "title" ? (
            <div id={`${titleId}-error`}>
              <FieldError text={problem.text} />
            </div>
          ) : null}
        </div>

        <div className="mt-6">
          <label htmlFor={descriptionId} className="mb-2 block text-site-small font-semibold text-site-fg-1">
            {t("descriptionLabel")}
          </label>
          <textarea
            ref={descriptionField}
            id={descriptionId}
            rows={5}
            value={description}
            maxLength={ISSUE_TEXT_MAX}
            required
            aria-required="true"
            aria-invalid={problem?.where === "description" ? true : undefined}
            aria-describedby={`${descriptionId}-info`}
            onChange={(event) => {
              setDescription(event.target.value);
              clearProblem("description");
            }}
            className="site-input min-h-[136px] resize-y"
            data-issue-description=""
          />
          <div id={`${descriptionId}-info`} className="mt-2 flex items-start justify-between gap-3 text-site-small">
            <div className="min-w-0">
              {problem?.where === "description" ? <FieldError text={problem.text} flush /> : <p className="text-site-fg-2">{t("descriptionHint")}</p>}
            </div>
            <p className={`shrink-0 tabular-nums ${description.length >= ISSUE_TEXT_MAX ? "font-semibold text-site-danger" : "text-site-fg-3"}`}>
              {t("counter", { count: String(description.length), max: String(ISSUE_TEXT_MAX) })}
            </p>
          </div>
        </div>

        <div className="mt-6">
          <label htmlFor={whereId} className="mb-2 flex flex-wrap items-baseline gap-x-2 text-site-small font-semibold text-site-fg-1">
            <span>{t("whereLabel")}</span>
            <span className="font-normal text-site-fg-3">({t("optional")})</span>
          </label>
          <input
            ref={whereField}
            id={whereId}
            type="text"
            value={where}
            maxLength={ISSUE_WHERE_MAX}
            autoComplete="off"
            autoCapitalize="none"
            aria-invalid={problem?.where === "where" ? true : undefined}
            aria-describedby={`${whereId}-info`}
            onChange={(event) => {
              setWhere(event.target.value);
              clearProblem("where");
            }}
            className="site-input"
            data-issue-where=""
          />
          <div id={`${whereId}-info`} className="mt-2 text-site-small">
            {problem?.where === "where" ? <FieldError text={problem.text} flush /> : <p className="text-site-fg-2">{t("whereHint")}</p>}
          </div>
        </div>

        <fieldset className="mt-6 min-w-0">
          <legend className="mb-2 text-site-small font-semibold text-site-fg-1">{t("severityLabel")}</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {ISSUE_SEVERITIES.map((level) => (
              <label
                key={level}
                data-severity={level}
                className="group relative flex min-w-0 cursor-pointer items-start gap-3 rounded-site-tile bg-site-ink-2 p-4 shadow-[inset_0_0_0_1px_var(--color-site-line-strong)] transition-[box-shadow,background-color] duration-200 ease-site-hover has-[:checked]:bg-[color-mix(in_srgb,var(--color-site-peach)_42%,var(--color-site-ink-2))] has-[:checked]:shadow-[inset_0_0_0_2px_var(--color-site-accent-text)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-site-accent-text"
              >
                <input
                  type="radio"
                  name={severityName}
                  value={level}
                  checked={severity === level}
                  onChange={() => {
                    setSeverity(level);
                    clearProblem("severity");
                  }}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-site-ink-2 shadow-[inset_0_0_0_1.5px_var(--color-site-line-strong)] transition-colors duration-200 group-has-[:checked]:bg-site-accent group-has-[:checked]:shadow-none"
                >
                  <span className="h-2 w-2 rounded-full bg-site-on-accent opacity-0 transition-opacity duration-200 group-has-[:checked]:opacity-100" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.9375rem] font-semibold leading-snug text-site-fg-1">{t(`severity.${level}.title`)}</span>
                  <span className="mt-1 block text-[0.8125rem] leading-[1.4] text-site-fg-2">{t(`severity.${level}.text`)}</span>
                </span>
              </label>
            ))}
          </div>
          {problem?.where === "severity" ? <FieldError text={problem.text} /> : null}
        </fieldset>

        <div className="mt-6">
          <AttachmentPicker
            queue={queue}
            label={t("filesLabel")}
            optional={t("optional")}
            addLabel={t("filesAdd")}
            hint={t("filesHint", { max: ISSUE_FILES_MAX })}
            listLabel={t("filesListLabel")}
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
          <p className="min-w-0 break-words text-site-small text-site-fg-2">{t("for", { project: project.name })}</p>
          <button
            type="submit"
            aria-disabled={busy || undefined}
            className={buttonClasses("primary", "lg", "w-full shrink-0 sm:w-auto")}
            data-issue-submit=""
          >
            {busy ? (
              <>
                <LoaderCircle aria-hidden="true" className="site-spin h-[1.1em] w-[1.1em]" strokeWidth={2} />
                {t("sending")}
              </>
            ) : (
              t("submit")
            )}
          </button>
        </div>
      </section>
    </form>
  );
}
