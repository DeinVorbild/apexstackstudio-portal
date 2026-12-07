import type { Metadata } from "next";
import { ArrowUpRight, CircleCheck, Download } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { StateCard } from "@/components/panel/StateCard";
import { RespondApproval } from "@/components/panel/write/approvals/RespondApproval";
import { FileGlyph } from "@/components/panel/write/FileGlyph";
import { displayUrl, safeHttpUrl } from "@/components/panel/write/format";
import { NoticeArea } from "@/components/panel/write/Notice";
import { PageHeader, SectionTitle } from "@/components/panel/write/PageHeader";
import { isId } from "@/components/panel/write/rules";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { timestampToDate } from "@/lib/format";
import type { PortalApproval } from "@/server/cc/types";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("approvals") };
}

/**
 * Odobrenja: Entwürfe, die auf die Antwort des Kunden warten (zuerst), und die schon beantworteten.
 * Titel, Beschreibung und Kommentar sind reiner Text; der Vorschau-Link wird nur als http(s)-Adresse
 * übernommen und öffnet in einem neuen Fenster.
 */
export default async function ApprovalsPage() {
  const { user, panel } = await requireSection("approvals");
  const t = await getTranslations("approvals");
  const common = await getTranslations("common");
  const write = await getTranslations("writeCommon");
  const format = await getFormatter();
  const approvals = await load(() => panel.getApprovals());

  const moment = (value: string | null) => {
    const date = value ? timestampToDate(value) : null;
    return date
      ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : null;
  };

  const pending = approvals.ok ? approvals.data.items.filter((a) => a.status === "pending") : [];
  const done = approvals.ok ? approvals.data.items.filter((a) => a.status !== "pending") : [];

  const Details = ({ approval }: { approval: PortalApproval }) => {
    const preview = safeHttpUrl(approval.previewUrl);
    const files = approval.files.filter((f) => isId(f.fileId));
    if (!preview && files.length === 0) return null;
    return (
      <div className="mt-5 space-y-4">
        {preview ? (
          <a href={preview} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "md", "max-w-full")}>
            <span className="min-w-0 truncate">
              {t("preview")}
              <span className="font-normal"> · {displayUrl(preview)}</span>
            </span>
            <span className="sr-only"> ({common("newTab")})</span>
            <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
          </a>
        ) : null}
        {files.length > 0 ? (
          <div>
            <p className="site-label">{t("files")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {files.map((file) => (
                <li key={file.fileId} className="min-w-0 max-w-full">
                  <a
                    href={`/api/files/${encodeURIComponent(file.fileId)}/download`}
                    download={file.name}
                    aria-label={write("downloadNamed", { name: file.name })}
                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[14px] bg-site-ink-3 px-3 py-2 text-site-small font-semibold text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)] transition-colors duration-200 hover:bg-site-ink-1"
                  >
                    <FileGlyph name={file.name} className="h-[18px] w-[18px] text-site-fg-2" />
                    <span className="min-w-0 break-all">{file.name}</span>
                    <Download aria-hidden="true" className="h-4 w-4 shrink-0 text-site-fg-2" strokeWidth={2} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />

      <div className="mt-9">
        {!approvals.ok ? (
          <Unavailable href="/odobrenja" />
        ) : approvals.data.items.length === 0 ? (
          <div className="max-w-[720px]">
            <StateCard icon={CircleCheck} title={t("empty.title")} text={t("empty.text")} />
          </div>
        ) : (
          <NoticeArea>
            <section aria-labelledby="ceka">
              <SectionTitle id="ceka">{t("pending")}</SectionTitle>
              {pending.length === 0 ? (
                <p className="site-card mt-4 flex max-w-[720px] items-center gap-2.5 px-5 py-5 text-site-body font-medium text-site-fg-1 sm:px-7">
                  <span className="site-dot" data-tone="quiet" aria-hidden="true" />
                  {t("nonePending")}
                </p>
              ) : (
                <ul className="mt-4 grid grid-cols-1 gap-4">
                  {pending.map((approval) => (
                    <li key={approval.id} data-approval={approval.id} data-status="pending" className="site-card p-5 sm:p-7">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                        <div className="min-w-0">
                          <p className="site-label break-words">{approval.project}</p>
                          <h3 className="mt-2 break-words text-site-tile text-site-fg-1">{approval.title}</h3>
                        </div>
                        <span className="site-chip" data-tone="accent">
                          {t("status.pending")}
                        </span>
                      </div>
                      {approval.description ? (
                        <p className="mt-3 max-w-[64ch] whitespace-pre-line text-site-body text-site-fg-2 [overflow-wrap:anywhere]">
                          {approval.description}
                        </p>
                      ) : null}
                      <Details approval={approval} />
                      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-site-line pt-5">
                        <RespondApproval id={approval.id} title={approval.title} />
                        {moment(approval.requestedAt) ? (
                          <p className="text-site-small text-site-fg-3">
                            {t("requested", { date: moment(approval.requestedAt) ?? "" })}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {done.length > 0 ? (
              <section aria-labelledby="odgovoreno" className="mt-10">
                <SectionTitle id="odgovoreno">{t("done")}</SectionTitle>
                <ul className="mt-4 grid grid-cols-1 gap-4">
                  {done.map((approval) => {
                    const responded = moment(approval.respondedAt);
                    return (
                      <li
                        key={approval.id}
                        data-approval={approval.id}
                        data-status={approval.status}
                        className="site-card p-5 sm:p-7"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                          <div className="min-w-0">
                            <p className="site-label break-words">{approval.project}</p>
                            <h3 className="mt-2 break-words text-[1.1875rem] font-semibold leading-snug tracking-[-0.01em] text-site-fg-1">
                              {approval.title}
                            </h3>
                          </div>
                          <span className="site-chip" data-tone={approval.status === "approved" ? "dark" : "accent"}>
                            {t(approval.status === "approved" ? "status.approved" : "status.changes_requested")}
                          </span>
                        </div>
                        {approval.comment ? (
                          <div className="mt-4 rounded-site-tile bg-site-ink-3 p-4">
                            <p className="site-label">{t("comment")}</p>
                            <p className="mt-1.5 whitespace-pre-line text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere]">
                              {approval.comment}
                            </p>
                          </div>
                        ) : null}
                        <Details approval={approval} />
                        {approval.respondedBy && responded ? (
                          <p className="mt-4 text-site-small text-site-fg-2">
                            {t("responded", { name: approval.respondedBy, date: responded })}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </NoticeArea>
        )}
      </div>
    </div>
  );
}
