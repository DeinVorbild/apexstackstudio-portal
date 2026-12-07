import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loadProject } from "@/components/panel/read/data";
import { ProjectView } from "@/components/panel/read/ProjectView";
import { Page, Unavailable } from "@/components/panel/read/ui";
import { panelContext } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("project");
  return { title: t("details") };
}

/**
 * Seite eines Projekts. Das Projekt wird in der Liste gesucht, die das Control Center für den
 * Schlüssel DIESES Benutzers liefert: Eine fremde oder verformte Kennung in der Adresse führt immer
 * zu „gibt es nicht“ – ebenso ein Zeitraum, der nicht angeboten wird (`?dana=7|30|90`).
 */
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { user, panel, me } = await panelContext();
  const features = me.ok ? me.data.features : null;
  const data = await loadProject(panel, features, id, query.dana);

  if (data.state === "not_found") notFound();
  if (data.state === "unavailable") {
    return (
      <Page>
        <Unavailable headingLevel={1} retryHref="/" />
      </Page>
    );
  }
  return <ProjectView data={data} features={features} lang={user.language} now={Date.now()} path={`/projekti/${data.project.id}`} />;
}
