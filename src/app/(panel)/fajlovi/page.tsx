import type { Metadata } from "next";
import { Fragment } from "react";
import { Download, FolderOpen } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/components/Link";
import { StateCard } from "@/components/panel/StateCard";
import { FileGlyph } from "@/components/panel/write/FileGlyph";
import { FileUploader } from "@/components/panel/write/files/FileUploader";
import { decimalMark, formatBytes } from "@/components/panel/write/format";
import { PageHeader, SectionTitle } from "@/components/panel/write/PageHeader";
import { isId } from "@/components/panel/write/rules";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { timestampToDate } from "@/lib/format";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("files") };
}

/**
 * Fajlovi: was der Kunde geschickt hat (Logo, Texte, Fotos) und was ApexStack ihm geschickt hat.
 * Hochladen oben, darunter die Liste – auf Wunsch nur zu einem Projekt (?projekat=<id>).
 */
export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ projekat?: string | string[] }>;
}) {
  const { user, panel, me } = await requireSection("files");
  const t = await getTranslations("files");
  const common = await getTranslations("writeCommon");
  const format = await getFormatter();
  const mark = decimalMark(await getLocale());

  const projects = me.ok ? me.data.projects.map((p) => ({ id: p.id, name: p.name })) : [];
  const { projekat } = await searchParams;
  // Filter nur auf ein Projekt, das dieser Kunde wirklich hat – alles andere heißt „alle“
  const filter = typeof projekat === "string" && isId(projekat) && projects.some((p) => p.id === projekat) ? projekat : null;
  const files = await load(() => panel.getFiles(filter ?? undefined));
  const projectName = (id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? null) : null);

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />

      <div className="mt-8">
        <FileUploader key={filter ?? "alle"} projects={projects} defaultProjectId={filter ?? (projects.length === 1 ? (projects[0]?.id ?? null) : null)} />
      </div>

      <section aria-labelledby="lista-fajlova" className="mt-10">
        <SectionTitle
          id="lista-fajlova"
          aside={files.ok && files.data.items.length > 0 ? t("list.count", { count: files.data.items.length }) : undefined}
        >
          {t("list.title")}
        </SectionTitle>

        {projects.length > 0 ? (
          <nav aria-label={t("filter.label")} className="mt-4">
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {[{ id: null as string | null, name: t("filter.all") }, ...projects].map((p) => {
                const current = p.id === filter;
                return (
                  <li key={p.id ?? "alle"} className="shrink-0">
                    <Link
                      href={p.id ? `/fajlovi?projekat=${encodeURIComponent(p.id)}` : "/fajlovi"}
                      scroll={false}
                      aria-current={current ? "true" : undefined}
                      className={`inline-flex min-h-11 items-center rounded-full px-4 text-site-small font-semibold transition-colors duration-200 ${
                        current
                          ? "bg-site-fg-1 text-site-ink-0"
                          : "bg-site-ink-2 text-site-fg-2 shadow-[inset_0_0_0_1px_var(--color-site-line)] hover:text-site-fg-1"
                      }`}
                    >
                      {p.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}

        <div className="mt-4">
          {!files.ok ? (
            <Unavailable href="/fajlovi" />
          ) : files.data.items.length === 0 ? (
            <div className="max-w-[720px]">
              <StateCard icon={FolderOpen} title={t("empty.title")} text={filter ? t("empty.filtered") : t("empty.text")} />
            </div>
          ) : (
            <div className="site-card overflow-hidden">
              <div
                aria-hidden="true"
                className="hidden grid-cols-[40px_minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_76px_112px_minmax(0,1.2fr)_44px] items-center gap-x-4 border-b border-site-line px-6 py-3 xl:grid"
              >
                <span />
                <span className="site-label">{t("list.name")}</span>
                <span className="site-label">{t("list.project")}</span>
                <span className="site-label">{t("list.category")}</span>
                <span className="site-label">{t("list.size")}</span>
                <span className="site-label">{t("list.date")}</span>
                <span className="site-label">{t("list.from")}</span>
                <span />
              </div>
              <ul className="divide-y divide-site-line">
                {files.data.items.map((file) => {
                  const date = timestampToDate(file.uploadedAt);
                  const from =
                    file.uploadedBy === "apexstack" ? t("list.fromApexstack", { name: file.uploaderName }) : file.uploaderName;
                  const project = projectName(file.projectId) ?? common("noProject");
                  const cells: Array<{ label: string; value: string; nowrap?: boolean }> = [
                    { label: t("list.project"), value: project },
                    { label: t("list.category"), value: t(`category.${file.category}`) },
                    { label: t("list.size"), value: formatBytes(file.sizeBytes, mark), nowrap: true },
                    {
                      label: t("list.date"),
                      value: date ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric" }) : "",
                      nowrap: true,
                    },
                    { label: t("list.from"), value: from },
                  ];
                  return (
                    <li
                      key={file.id}
                      data-file-id={file.id}
                      className="grid grid-cols-[40px_minmax(0,1fr)_44px] items-center gap-x-3 px-4 py-3 sm:px-6 xl:grid-cols-[40px_minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_76px_112px_minmax(0,1.2fr)_44px] xl:gap-x-4"
                    >
                      <span className="row-span-2 flex h-10 w-10 items-center justify-center self-start rounded-xl bg-site-ink-3 text-site-fg-2 xl:row-span-1 xl:self-center">
                        <FileGlyph name={file.name} mime={file.mime} />
                      </span>
                      <p className="break-all text-[0.9375rem] font-semibold leading-snug text-site-fg-1">{file.name}</p>
                      <div className="col-start-2 row-start-2 flex flex-wrap gap-x-2 text-site-small text-site-fg-2 xl:contents">
                        {/* am Handy zwei Zeilen (Projekt · Art · Größe / Datum · von) – so steht nie ein Trennpunkt am Zeilenende */}
                        {cells.map((cell, index) => (
                          <Fragment key={cell.label}>
                            {index === 3 ? <span aria-hidden="true" className="basis-full xl:hidden" /> : null}
                            <span className={`${cell.nowrap ? "whitespace-nowrap" : "break-words"} xl:min-w-0`}>
                              <span className="sr-only">{cell.label}: </span>
                              {cell.value}
                              {index < cells.length - 1 && index !== 2 ? (
                                <span aria-hidden="true" className="pl-2 text-site-deco xl:hidden">
                                  ·
                                </span>
                              ) : null}
                            </span>
                          </Fragment>
                        ))}
                      </div>
                      <a
                        href={`/api/files/${encodeURIComponent(file.id)}/download`}
                        download={file.name}
                        aria-label={common("downloadNamed", { name: file.name })}
                        title={common("download")}
                        className="col-start-3 row-span-2 row-start-1 flex h-11 w-11 items-center justify-center self-center rounded-full text-site-fg-1 transition-colors duration-200 hover:bg-site-fg-1 hover:text-site-ink-0 xl:col-start-8 xl:row-span-1"
                      >
                        <Download aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
