import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { loadDomains } from "@/components/panel/read/data";
import { DomainsView } from "@/components/panel/read/DomainsView";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("domains") };
}

/** Domeni i održavanje: Ablaufdaten (/domains) und Wartungen (/maintenance) des angemeldeten Kunden. */
export default async function Page_() {
  const { user, panel } = await requireSection("domains");
  const t = await getTranslations("nav");
  const data = await loadDomains(panel);
  return <DomainsView data={data} lang={user.language} now={Date.now()} title={t("domains")} />;
}
