import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loadReports } from "@/components/panel/read/data";
import { ReportsEmpty, ReportsView } from "@/components/panel/read/ReportsView";
import { Page, PageHead, Unavailable } from "@/components/panel/read/ui";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("reports") };
}

/**
 * Izvještaji: `?mjesec=JJJJ-MM` (Vorgabe: der neueste Monat). Der Monat wird streng geprüft und muss
 * in der Liste stehen, die das Control Center für diesen Benutzer liefert – sonst „gibt es nicht“.
 * Das PDF kommt über `/api/reports/<monat>/pdf` vom Panel selbst.
 */
export default async function Page_({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const { user, panel } = await requireSection("reports");
  const t = await getTranslations("nav");
  const data = await loadReports(panel, query.mjesec);

  if (data.state === "not_found") notFound();
  if (data.state === "unavailable") {
    return (
      <Page>
        <PageHead title={t("reports")} />
        <Unavailable retryHref="/izvjestaji" />
      </Page>
    );
  }
  if (data.state === "empty") return <ReportsEmpty title={t("reports")} />;
  return <ReportsView data={data} lang={user.language} title={t("reports")} path="/izvjestaji" />;
}
