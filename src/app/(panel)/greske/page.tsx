import type { Metadata } from "next";
import { CircleCheck, Download, FolderOpen } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { StateCard } from "@/components/panel/StateCard";
import { FileGlyph } from "@/components/panel/write/FileGlyph";
import { IssueForm } from "@/components/panel/write/issues/IssueForm";
import { ReopenIssue } from "@/components/panel/write/issues/ReopenIssue";
import { NoticeArea } from "@/components/panel/write/Notice";
import { PageHeader, SectionTitle } from "@/components/panel/write/PageHeader";
import { isId, isIssueId } from "@/components/panel/write/rules";
import { StepTrack } from "@/components/panel/write/StepTrack";
import { TicketReply } from "@/components/panel/write/tickets/TicketReply";
import { TicketThread } from "@/components/panel/write/tickets/TicketThread";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { timestampToDate } from "@/lib/format";
import type { IssueSeverity, IssueStatus } from "@/server/cc/types";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("issues") };
}

const STATUS_TONE: Record<IssueStatus, "accent" | "dark" | undefined> = {
  reported: undefined,
  in_progress: "accent",
  resolved: "dark",
  rejected: undefined,
};

/** Weg einer Meldung in drei Schritten; „kein Fehler“ hat keinen Weg mehr (null) */
const ISSUE_STEPS = ["reported", "in_progress", "resolved"] as const;

function issueStep(status: IssueStatus): { current: number; finished: boolean } | null {
  if (status === "reported") return { current: 0, finished: false };
  if (status === "in_progress") return { current: 1, finished: false };
  if (status === "resolved") return { current: 2, finished: true };
  return null;
}

/**
 * Prijava greške: Der Kunde meldet, was nicht funktioniert – mit kurzem Titel, Beschreibung, Ort,
 * Dringlichkeit und Screenshots. Darunter stehen seine Meldungen mit ihrem Stand (Prijavljeno →
 * U radu → Riješeno bzw. „Nije greška“ mit der Antwort von ApexStack). Ist etwas trotz „behoben“
 * oder „kein Fehler“ noch nicht in Ordnung, öffnet „Još ne radi“ die Meldung wieder.
 *
 * Hier gibt es kein Angebot und keine Rechnung, und die Seite sagt nichts über Kosten.
 * Texte des Kunden und die Antwort von ApexStack sind reiner Text.
 */
export default async function IssuesPage() {
  const { user, panel, me } = await requireSection("issues");
  const t = await getTranslations("issues");
  const home = await getTranslations("home");
  const write = await getTranslations("writeCommon");
  const format = await getFormatter();

  if (!me.ok) {
    return (
      <div>
        <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />
        <div className="mt-9">
          <Unavailable href="/greske" />
        </div>
      </div>
    );
  }

  const projects = me.data.projects.map((p) => ({ id: p.id, name: p.name }));
  const issues = await load(() => panel.getIssues());

  const day = (value: string) => {
    const date = timestampToDate(value);
    return date ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric" }) : "";
  };
  const moment = (value: string) => {
    const date = timestampToDate(value);
    return date
      ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : "";
  };

  const SeverityChip = ({ severity }: { severity: IssueSeverity }) =>
    severity === "blocking" ? (
      <span className="site-chip bg-[color-mix(in_srgb,var(--color-site-danger)_10%,var(--color-site-ink-2))] text-site-danger shadow-none">
        {t("list.severity.blocking")}
      </span>
    ) : (
      <span className="site-chip">{t(`list.severity.${severity}`)}</span>
    );

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />

      <div className="mt-8">
        <NoticeArea
          before={
            projects.length > 0 ? (
              <div className="mb-10">
                <IssueForm projects={projects} />
              </div>
            ) : (
              <div className="mb-10 max-w-[720px]">
                <StateCard icon={FolderOpen} title={home("empty.title")} text={home("empty.text")} />
              </div>
            )
          }
        >
          <section id="tvoje-prijave" aria-labelledby="tvoje-prijave-naslov">
            <SectionTitle
              id="tvoje-prijave-naslov"
              aside={issues.ok && issues.data.items.length > 0 ? t("list.count", { count: issues.data.items.length }) : undefined}
            >
              {t("list.title")}
            </SectionTitle>
            <div className="mt-4">
              {!issues.ok ? (
                <Unavailable href="/greske" />
              ) : issues.data.items.length === 0 ? (
                <div className="max-w-[720px]">
                  <StateCard icon={CircleCheck} title={t("list.empty.title")} text={t("list.empty.text")} />
                </div>
              ) : (
                <ul className="grid grid-cols-1 gap-4">
                  {issues.data.items.map((issue) => {
                    const step = issueStep(issue.status);
                    const files = issue.files.filter((f) => isId(f.fileId));
                    const changed = issue.updatedAt !== issue.createdAt;
                    const canReopen = (issue.status === "resolved" || issue.status === "rejected") && isIssueId(issue.id);
                    return (
                      <li key={issue.id} data-issue={issue.id} data-status={issue.status} className="site-card p-5 sm:p-7">
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                          <div className="min-w-0">
                            <p className="site-label break-words">{issue.project}</p>
                            <h3 className="mt-2 text-[1.1875rem] font-semibold leading-snug tracking-[-0.01em] text-site-fg-1 [overflow-wrap:anywhere]">
                              {issue.title}
                            </h3>
                            <p className="mt-1.5 text-site-small text-site-fg-3 [overflow-wrap:anywhere]">
                              {t("list.sentBy", { date: day(issue.createdAt), name: issue.createdBy })}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityChip severity={issue.severity} />
                            <span className="site-chip" data-tone={STATUS_TONE[issue.status]}>
                              {t(`list.status.${issue.status}`)}
                            </span>
                          </div>
                        </div>

                        {step ? (
                          <div className="mt-6">
                            <StepTrack
                              label={t("list.stepsLabel")}
                              steps={ISSUE_STEPS.map((name) => t(`list.step.${name}`))}
                              current={step.current}
                              finished={step.finished}
                            />
                          </div>
                        ) : null}

                        <div className="mt-5 rounded-site-tile bg-site-ink-3 p-4">
                          <p className="site-label">{t("list.description")}</p>
                          <p className="mt-1.5 whitespace-pre-line text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere]">
                            {issue.description}
                          </p>
                          {issue.where ? (
                            <>
                              <p className="site-label mt-4">{t("list.where")}</p>
                              <p className="mt-1.5 text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere]">{issue.where}</p>
                            </>
                          ) : null}
                        </div>

                        {files.length > 0 ? (
                          <div className="mt-4">
                            <p className="site-label">{t("list.files")}</p>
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

                        {issue.reply ? (
                          <div className="mt-4 rounded-site-tile bg-site-peach p-4">
                            <p className="site-label text-site-accent-text">{t("list.reply")}</p>
                            <p className="mt-1.5 whitespace-pre-line text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere]">
                              {issue.reply}
                            </p>
                          </div>
                        ) : null}

                        {issue.messages.length > 0 || (issue.canMessage && isIssueId(issue.id)) ? (
                          <div className="mt-5 border-t border-site-line pt-5">
                            <p className="site-label">{write("conversation.title")}</p>
                            <TicketThread messages={issue.messages} />
                            {issue.canMessage && isIssueId(issue.id) ? <TicketReply kind="issue" id={issue.id} /> : null}
                          </div>
                        ) : null}

                        <div className="mt-6 flex flex-col gap-4 border-t border-site-line pt-5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-site-small text-site-fg-2">{t(`list.state.${issue.status}`)}</p>
                            {changed ? (
                              <p className="mt-1 text-site-small text-site-fg-3">{t("list.updated", { date: moment(issue.updatedAt) })}</p>
                            ) : null}
                          </div>
                          {canReopen ? <ReopenIssue id={issue.id} title={issue.title} /> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </NoticeArea>
      </div>
    </div>
  );
}
