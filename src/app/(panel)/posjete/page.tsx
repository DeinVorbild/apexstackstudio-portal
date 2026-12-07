import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loadVisitors } from "@/components/panel/read/data";
import { Page, PageHead, Unavailable } from "@/components/panel/read/ui";
import { VisitorsOff, VisitorsView } from "@/components/panel/read/VisitorsView";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("visitors") };
}

/**
 * Posjete: `?dana=7|30|90|180` (Vorgabe 30) und `?sajt=<Kennung>` (Vorgabe: die erste Website).
 * Beides wird streng geprüft; die Website muss in der Liste stehen, die das Control Center für
 * diesen Benutzer liefert – sonst „gibt es nicht“.
 */
export default async function Page_({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const { user, panel } = await requireSection("visitors");
  const t = await getTranslations("nav");
  const data = await loadVisitors(panel, query.dana, query.sajt);

  if (data.state === "not_found") notFound();
  if (data.state === "unavailable") {
    return (
      <Page>
        <PageHead title={t("visitors")} />
        <Unavailable retryHref="/posjete" />
      </Page>
    );
  }
  // keine Besucherzählung eingerichtet: eigener, ehrlicher Zustand statt „0 Besuche“
  if (data.state === "off") return <VisitorsOff title={t("visitors")} />;
  return <VisitorsView data={data} lang={user.language} now={Date.now()} title={t("visitors")} path="/posjete" />;
}
