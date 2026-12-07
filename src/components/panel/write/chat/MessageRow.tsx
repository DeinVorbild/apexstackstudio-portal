"use client";

import { Fragment, memo, useMemo } from "react";
import { Check, CheckCheck, CircleAlert, Clock3, Download } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  clockTime,
  isReadByApexStack,
  linkify,
  type ChatAttachment,
  type ChatItem,
  type PendingItem,
} from "../chat-model";
import { FileGlyph } from "../FileGlyph";
import { formatBytes } from "../format";
import { isId } from "../rules";

/** Text einer Nachricht: immer reiner Text. Nur vollständige http(s)-Adressen werden zu Links. */
function MessageText({ text, own }: { text: string; own: boolean }) {
  const common = useTranslations("common");
  const parts = useMemo(() => linkify(text), [text]);
  return (
    <p className="whitespace-pre-wrap text-[1rem] leading-[1.42] [overflow-wrap:anywhere]">
      {parts.map((part, index) =>
        part.kind === "link" ? (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`font-medium underline decoration-1 underline-offset-[3px] ${
              own ? "text-site-ink-0 hover:text-white" : "text-site-accent-text hover:text-site-fg-1"
            }`}
          >
            {part.value}
            <span className="sr-only"> ({common("newTab")})</span>
          </a>
        ) : (
          <Fragment key={index}>{part.value}</Fragment>
        ),
      )}
    </p>
  );
}

function Attachments({ files, own, mark, linked }: { files: ChatAttachment[]; own: boolean; mark: "," | "."; linked: boolean }) {
  const t = useTranslations("chat.file");
  if (files.length === 0) return null;
  const tone = own
    ? "bg-white/10 text-site-ink-0 hover:bg-white/[0.16]"
    : "bg-site-ink-2 text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)] hover:bg-site-ink-0";
  return (
    <ul className="space-y-1.5">
      {files.map((file) => {
        const size = formatBytes(file.sizeBytes, mark);
        const inner = (
          <>
            <FileGlyph name={file.name} mime={file.mime} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-site-small font-semibold">{file.name}</span>
              <span className={`block text-site-caption ${own ? "text-site-ink-0/70" : "text-site-fg-2"}`}>{size}</span>
            </span>
          </>
        );
        return (
          <li key={file.fileId}>
            {linked && isId(file.fileId) ? (
              <a
                href={`/api/files/${encodeURIComponent(file.fileId)}/download`}
                download={file.name}
                aria-label={t("download", { name: file.name, size })}
                className={`flex min-h-12 min-w-0 items-center gap-3 rounded-[14px] px-3 py-2 transition-colors duration-200 ${tone}`}
              >
                {inner}
                <Download aria-hidden="true" className="h-4 w-4 shrink-0 opacity-80" strokeWidth={2} />
              </a>
            ) : (
              <span className={`flex min-h-12 min-w-0 items-center gap-3 rounded-[14px] px-3 py-2 ${tone}`}>{inner}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function bubbleShape(own: boolean, first: boolean, last: boolean): string {
  const base = "rounded-[20px]";
  if (own) return `${base} ${first ? "" : "rounded-tr-[8px]"} ${last ? "rounded-br-[6px]" : "rounded-br-[8px]"}`;
  return `${base} ${first ? "" : "rounded-tl-[8px]"} ${last ? "rounded-bl-[6px]" : "rounded-bl-[8px]"}`;
}

/** Eine bestätigte Nachricht: eigene rechts (dunkel), ApexStack links (hell) mit Namen. */
export const MessageRow = memo(function MessageRow({
  message,
  first,
  last,
  readUpTo,
  mark,
  unread,
}: {
  message: ChatItem;
  first: boolean;
  last: boolean;
  readUpTo: string | null;
  mark: "," | ".";
  /** noch ungelesene Nachricht von ApexStack – wird beobachtet und beim Erscheinen als gelesen gemeldet */
  unread: boolean;
}) {
  const t = useTranslations("chat");
  const common = useTranslations("writeCommon");
  const own = message.from === "customer";
  const read = own && isReadByApexStack(message, readUpTo);
  return (
    <li
      data-message-id={message.id}
      data-from={message.from}
      data-status={own ? (read ? "read" : "sent") : undefined}
      data-unread={unread ? "" : undefined}
      className={`flex flex-col ${own ? "items-end" : "items-start"} ${first ? "mt-3" : "mt-1"}`}
    >
      {first ? (
        <p className={`mb-1 px-1 text-site-caption font-semibold ${own ? "sr-only" : "text-site-fg-2"}`}>
          {own ? common("you") : message.authorName}
          {own ? null : <span className="font-normal text-site-fg-3"> · {common("apexstack")}</span>}
        </p>
      ) : null}
      <div
        className={`max-w-[min(86%,560px)] px-3.5 py-2.5 ${bubbleShape(own, first, last)} ${
          own ? "bg-site-fg-1 text-site-ink-0" : "bg-site-ink-1 text-site-fg-1"
        }`}
      >
        <div className="space-y-2">
          <Attachments files={message.attachments} own={own} mark={mark} linked />
          {message.text ? <MessageText text={message.text} own={own} /> : null}
        </div>
        <p
          className={`mt-1 flex items-center justify-end gap-1 text-[0.6875rem] leading-none tabular-nums ${
            own ? "text-site-ink-0/70" : "text-site-fg-3"
          }`}
        >
          <time dateTime={message.at}>{clockTime(message.at)}</time>
          {own ? (
            read ? (
              <>
                <CheckCheck aria-hidden="true" className="h-[15px] w-[15px] text-site-accent" strokeWidth={2.25} />
                <span className="sr-only">{t("status.read")}</span>
              </>
            ) : (
              <>
                <Check aria-hidden="true" className="h-[15px] w-[15px]" strokeWidth={2.25} />
                <span className="sr-only">{t("status.sent")}</span>
              </>
            )
          ) : null}
        </p>
      </div>
    </li>
  );
});

/** Eine eigene Nachricht, die gerade gesendet wird oder nicht ankam (mit „erneut senden“ und „löschen“). */
export function PendingRow({
  pending,
  first,
  last,
  mark,
  onRetry,
  onDiscard,
}: {
  pending: PendingItem;
  first: boolean;
  last: boolean;
  mark: "," | ".";
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations("chat");
  const failed = pending.status === "failed";
  return (
    <li
      data-pending={pending.status}
      className={`flex flex-col items-end ${first ? "mt-3" : "mt-1"}`}
    >
      <div
        className={`max-w-[min(86%,560px)] px-3.5 py-2.5 ${bubbleShape(true, first, last)} ${
          failed
            ? "bg-site-ink-2 text-site-fg-1 shadow-[inset_0_0_0_1.5px_var(--color-site-danger)]"
            : "bg-site-fg-1/80 text-site-ink-0"
        }`}
      >
        <div className="space-y-2">
          <Attachments files={pending.attachments} own={!failed} mark={mark} linked={false} />
          {pending.text ? <MessageText text={pending.text} own={!failed} /> : null}
        </div>
        {failed ? null : (
          <p className="mt-1 flex items-center justify-end gap-1 text-[0.6875rem] leading-none text-site-ink-0/70">
            <Clock3 aria-hidden="true" className="h-[13px] w-[13px]" strokeWidth={2.25} />
            <span>{t("status.sending")}</span>
          </p>
        )}
      </div>
      {failed ? (
        <div className="mt-1 flex max-w-full flex-wrap items-center justify-end gap-x-4 text-site-small">
          <p className="flex items-center gap-1.5 font-medium text-site-danger">
            <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span>
              {t("status.failed")} · {t(`failed.${pending.problem ?? "unavailable"}`)}
            </span>
          </p>
          <span className="flex items-center gap-4">
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-md font-semibold text-site-accent-text underline-offset-4 hover:text-site-fg-1 hover:underline"
            >
              {t("failed.retry")}
            </button>
            <button
              type="button"
              onClick={onDiscard}
              className="min-h-11 rounded-md font-semibold text-site-fg-2 underline-offset-4 hover:text-site-fg-1 hover:underline"
            >
              {t("failed.discard")}
            </button>
          </span>
        </div>
      ) : null}
    </li>
  );
}
