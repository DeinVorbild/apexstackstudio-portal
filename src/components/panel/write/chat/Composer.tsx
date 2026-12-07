"use client";

import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ArrowUp, Check, CircleAlert, Paperclip, RotateCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { UploadedFile } from "../client-api";
import type { ChatAttachment } from "../chat-model";
import { FileGlyph } from "../FileGlyph";
import { decimalMark, formatBytes } from "../format";
import { CHAT_ATTACHMENTS_MAX, CHAT_TEXT_MAX, FILE_ACCEPT, normalizeChatText } from "../rules";
import { canRetryUpload, useUploadQueue, type UploadEntry } from "../useUploadQueue";

export interface ComposerHandle {
  /** Dateien anhängen (Ablegen auf dem Chat) */
  addFiles: (files: File[]) => void;
  /** eine verworfene Nachricht zurück in das Eingabefeld legen */
  restore: (text: string, files: ChatAttachment[]) => void;
  isEmpty: () => boolean;
  focus: () => void;
}

type Hint = "tooMany" | "waitUploads" | "fixUploads" | "tooLong";

const COUNTER_FROM = CHAT_TEXT_MAX - 500;
const MAX_INPUT_HEIGHT = 168;

/**
 * Eingabe des Chats: Text (Enter sendet, Umschalt+Enter = neue Zeile; am Handy sendet der Knopf),
 * Anhänge mit Fortschritt und Fehler je Datei. Dateien gehen sofort hoch; gesendet wird erst, wenn
 * alle fertig sind.
 */
export function Composer({
  ref,
  onSend,
  canAttach,
}: {
  ref?: Ref<ComposerHandle>;
  onSend: (text: string, attachments: ChatAttachment[]) => void;
  canAttach: boolean;
}) {
  const t = useTranslations("chat");
  const mark = decimalMark(useLocale());
  const inputId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState("");
  const draftRef = useRef("");
  const [hint, setHint] = useState<Hint | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const queue = useUploadQueue();

  const setText = useCallback((value: string) => {
    draftRef.current = value;
    setDraft(value);
  }, []);

  // Höhe des Feldes folgt dem Text (bis zu einer Grenze, danach scrollt es)
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT)}px`;
  }, [draft]);

  const addFiles = useCallback(
    (files: File[]) => {
      if (!canAttach || files.length === 0) return;
      const room = CHAT_ATTACHMENTS_MAX - queue.entries.length;
      if (files.length > room) setHint("tooMany");
      else setHint(null);
      if (room > 0) queue.add(files.slice(0, room), { category: "material" });
    },
    [canAttach, queue],
  );

  useImperativeHandle(
    ref,
    () => ({
      addFiles,
      restore: (text, files) => {
        setText(text);
        queue.restore(files.map((f): UploadedFile => ({ id: f.fileId, name: f.name, sizeBytes: f.sizeBytes, mime: f.mime })));
        textarea.current?.focus();
      },
      isEmpty: () => draftRef.current.trim() === "" && queue.entries.length === 0,
      focus: () => textarea.current?.focus(),
    }),
    [addFiles, queue, setText],
  );

  const ready = queue.entries.filter((e) => e.status === "done" && e.uploaded);
  const hasFailed = queue.entries.some((e) => e.status === "failed");
  const canSend = (normalizeChatText(draft).length > 0 || ready.length > 0) && !queue.busy && !hasFailed;

  const submit = () => {
    const text = normalizeChatText(draftRef.current);
    if (queue.busy) {
      setHint("waitUploads");
      return;
    }
    if (queue.entries.some((e) => e.status === "failed")) {
      setHint("fixUploads");
      return;
    }
    const files = queue.entries.flatMap((e) => (e.status === "done" && e.uploaded ? [e.uploaded] : []));
    if (!text && files.length === 0) return;
    if (text.length > CHAT_TEXT_MAX) {
      setHint("tooLong");
      return;
    }
    // Feld sofort leeren: ein zweites Enter findet nichts mehr zum Senden
    setText("");
    queue.reset();
    setHint(null);
    onSend(
      text,
      files.map((f) => ({ fileId: f.id, name: f.name, sizeBytes: f.sizeBytes, mime: f.mime })),
    );
    textarea.current?.focus();
  };

  const showCounter = draft.length >= COUNTER_FROM;
  const hintText =
    hint === "tooMany"
      ? t("attach.tooMany", { max: CHAT_ATTACHMENTS_MAX })
      : hint === "waitUploads"
        ? t("input.waitUploads")
        : hint === "fixUploads"
          ? t("input.fixUploads")
          : hint === "tooLong"
            ? t("input.tooLong", { max: CHAT_TEXT_MAX })
            : null;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="shrink-0 border-t border-site-line bg-site-ink-2 px-3 pb-3 pt-3 sm:px-5"
    >
      {queue.entries.length > 0 ? (
        <ul
          aria-label={t("attach.listLabel")}
          className="mb-2 grid max-h-[136px] grid-cols-1 gap-2 overflow-y-auto overscroll-contain sm:max-h-[196px] sm:grid-cols-2"
        >
          {queue.entries.map((entry) => (
            <AttachmentChip
              key={entry.localId}
              entry={entry}
              mark={mark}
              onRemove={() => {
                queue.remove(entry.localId);
                setHint(null);
              }}
              onRetry={() => queue.retry(entry.localId)}
            />
          ))}
        </ul>
      ) : null}

      <div className="flex items-end gap-2">
        {canAttach ? (
          <>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              aria-label={t("attach.button")}
              title={t("attach.button")}
              className="flex h-12 w-11 shrink-0 items-center justify-center rounded-full text-site-fg-2 transition-colors duration-200 hover:bg-site-ink-1 hover:text-site-fg-1"
            >
              <Paperclip aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </button>
            <input
              ref={fileInput}
              type="file"
              hidden
              multiple
              accept={FILE_ACCEPT}
              data-chat-file-input=""
              onChange={(event) => {
                addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </>
        ) : null}

        <div className="min-w-0 flex-1">
          <label htmlFor={inputId} className="sr-only">
            {t("input.label")}
          </label>
          <textarea
            ref={textarea}
            id={inputId}
            rows={1}
            value={draft}
            maxLength={CHAT_TEXT_MAX}
            placeholder={t("input.placeholder")}
            aria-describedby={hintId}
            enterKeyHint="enter"
            autoComplete="off"
            onChange={(event) => {
              setText(event.target.value);
              if (hint === "tooLong") setHint(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              // Am Handy (Finger statt Maus) macht Enter eine neue Zeile – gesendet wird mit dem Knopf.
              if (window.matchMedia("(pointer: coarse)").matches) return;
              event.preventDefault();
              submit();
            }}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (files.length === 0) return;
              if (!event.clipboardData.getData("text/plain")) event.preventDefault();
              addFiles(files);
            }}
            className="block max-h-[168px] min-h-12 w-full resize-none rounded-[24px] border border-site-line-strong bg-site-ink-0 px-4 py-[11px] text-[1.0625rem] leading-[1.4] text-site-fg-1 placeholder:text-site-fg-3"
          />
        </div>

        <button
          type="submit"
          aria-label={t("input.send")}
          title={t("input.send")}
          aria-disabled={canSend ? undefined : true}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-site-accent text-site-on-accent shadow-site-cta transition-[background-color,opacity,transform] duration-200 hover:bg-site-accent-hover active:scale-[0.96] aria-disabled:cursor-not-allowed aria-disabled:bg-site-ink-1 aria-disabled:text-site-fg-3 aria-disabled:shadow-none motion-reduce:active:scale-100"
        >
          <ArrowUp aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={2.25} />
        </button>
      </div>

      {/* Meldung für Vorleseprogramme: immer vorhanden, damit jede Änderung vorgelesen wird */}
      <p role="status" className="sr-only">
        {hintText}
      </p>
      <div
        id={hintId}
        className={`mt-1.5 flex items-start justify-between gap-3 px-1 text-site-caption text-site-fg-3 ${
          hintText || showCounter ? "" : "max-lg:hidden [@media(pointer:coarse)]:hidden"
        }`}
      >
        {hintText ? (
          <p aria-hidden="true" className="font-medium text-site-danger">
            {hintText}
          </p>
        ) : (
          <p className="max-lg:hidden [@media(pointer:coarse)]:hidden">{t("input.hint")}</p>
        )}
        {showCounter ? (
          <p className={`ml-auto shrink-0 tabular-nums ${draft.length >= CHAT_TEXT_MAX ? "font-semibold text-site-danger" : ""}`}>
            {t("input.counter", { count: String(draft.length), max: String(CHAT_TEXT_MAX) })}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function AttachmentChip({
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
  const t = useTranslations("chat.attach");
  const failed = entry.status === "failed";
  const reason =
    entry.problem === "tooLarge"
      ? t("tooLarge")
      : entry.problem === "type" || entry.problem === "mismatch"
        ? t("type")
        : entry.problem === "empty"
          ? t("empty")
          : t("failed");
  return (
    <li
      data-upload-status={entry.status}
      className={`flex min-w-0 items-center gap-2.5 rounded-2xl py-1.5 pl-3 pr-1 ${
        failed ? "bg-[color-mix(in_srgb,var(--color-site-danger)_8%,var(--color-site-ink-2))]" : "bg-site-ink-3"
      } shadow-[inset_0_0_0_1px_var(--color-site-line)]`}
    >
      <span className={failed ? "text-site-danger" : "text-site-fg-2"}>
        {failed ? (
          <CircleAlert aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
        ) : (
          <FileGlyph name={entry.name} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-site-small font-semibold text-site-fg-1">{entry.name}</span>
        {entry.status === "uploading" ? (
          <span className="mt-1 flex items-center gap-2">
            <progress
              className="site-progress h-1"
              max={100}
              value={entry.percent}
              aria-label={t("uploading", { percent: String(entry.percent) })}
            />
            <span aria-hidden="true" className="shrink-0 text-site-caption tabular-nums text-site-fg-2">
              {entry.percent} %
            </span>
          </span>
        ) : (
          <span className={`block truncate text-site-caption ${failed ? "font-medium text-site-danger" : "text-site-fg-2"}`}>
            {failed
              ? reason
              : entry.status === "waiting"
                ? t("waiting")
                : `${formatBytes(entry.size, mark)} · ${t("done")}`}
          </span>
        )}
      </span>
      {entry.status === "done" ? (
        <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-site-fg-2" strokeWidth={2.25} />
      ) : null}
      {canRetryUpload(entry) ? (
        <button
          type="button"
          onClick={onRetry}
          aria-label={t("retry", { name: entry.name })}
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-site-fg-2 hover:text-site-fg-1"
        >
          <RotateCw aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label={t("remove", { name: entry.name })}
        className="flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-site-fg-2 hover:text-site-fg-1"
      >
        <X aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
      </button>
    </li>
  );
}
