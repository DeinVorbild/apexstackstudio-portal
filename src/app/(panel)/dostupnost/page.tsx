import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loadUptime } from "@/components/panel/read/data";
import { Page, PageHead, Unavailable } from "@/components/panel/read/ui";
import { UptimeView } from "@/components/panel/read/UptimeView";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("uptime") };
}

/** Dostupnost: `?dana=7|30|90` (Vorgabe 30), streng geprüft – alles andere „gibt es nicht“. */
export default async function Page_({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const { user, panel, me } = await requireSection("uptime");
  const t = await getTranslations("nav");
  const data = await loadUptime(panel, query.dana, me.ok ? me.data.features : null);

  if (data.state === "not_found") notFound();
  if (data.state === "unavailable") {
    return (
      <Page>
        <PageHead title={t("uptime")} />
        <Unavailable retryHref="/dostupnost" />
      </Page>
    );
  }
  return (
    <UptimeView
      uptime={data.uptime}
      days={data.days}
      lang={user.language}
      now={Date.now()}
      title={t("uptime")}
      path="/dostupnost"
      kinds={data.kinds}
      labels={data.labels}
    />
  );
}
