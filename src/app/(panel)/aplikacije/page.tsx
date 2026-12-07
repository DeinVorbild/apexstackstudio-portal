import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppsView } from "@/components/panel/read/AppsView";
import { loadApps } from "@/components/panel/read/data";
import { Page, PageHead, Unavailable } from "@/components/panel/read/ui";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("apps") };
}

/** Aplikacije: Weg in den Store, Bewertungen und Downloads je App (iPhone und Android zusammen). */
export default async function AppsPage() {
  const { user, panel, me } = await requireSection("apps");
  const t = await getTranslations("nav");
  const data = await loadApps(panel, me.ok ? me.data.features : null);
  if (data.state === "unavailable") {
    return (
      <Page>
        <PageHead title={t("apps")} />
        <Unavailable retryHref="/aplikacije" />
      </Page>
    );
  }
  return <AppsView data={data} lang={user.language} now={Date.now()} title={t("apps")} />;
}
