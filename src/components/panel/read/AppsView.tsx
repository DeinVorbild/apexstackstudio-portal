import { Smartphone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/components/Link";
import type { Lang } from "@/lib/langs";
import type { PortalApp } from "@/server/cc/types";
import { AppCard } from "./AppCard";
import { InternalAppTile } from "./OverviewSorted";
import type { AppsData } from "./data";
import { dayShort } from "./dates";
import { groupApps, projectName, type AppGroup } from "./sort";
import { Card, Empty, Page, PageHead, PartUnavailable, SectionHead } from "./ui";
import styles from "./read.module.css";
import sorted from "./sorted.module.css";

type Ok = Extract<AppsData, { state: "ok" }>;

/** App-Projekte ohne App-Eintrag als schlichte App (Stand aus dem Projekt) – damit keine Plattform fehlt. */
function cardsOf(group: AppGroup): PortalApp[] {
  const cards = [...group.apps];
  for (const project of group.projects) {
    const platform = project.type === "ios_app" ? "ios" : "android";
    if (cards.some((a) => a.platform === platform)) continue;
    cards.push({
      appId: project.id,
      projectId: project.id,
      name: group.name,
      platform,
      version: null,
      published: project.stage === "live",
      rating: null,
      ratingCount: 0,
      storeUrl: null,
      store: {
        state: project.stage === "live" ? "live" : "development",
        since: null,
        version: null,
        releaseAt: null,
        liveVersion: null,
        liveSince: null,
      },
    });
  }
  return cards.sort((a, b) => (a.platform === b.platform ? 0 : a.platform === "ios" ? -1 : 1));
}

/**
 * Aplikacije: je App (iPhone und Android zusammen) der Weg in den Store, ein klarer Satz zum Stand,
 * Bewertungen, Downloads und Verlauf – für Kunden ohne Technik-Wissen.
 */
export async function AppsView({ data, lang, now, title }: { data: Ok; lang: Lang; now: number; title: string }) {
  const t = await getTranslations("sorted");
  const p = await getTranslations("project");
  const apps = data.apps.ok ? data.apps.data.items : [];
  const usage = data.usage?.ok ? data.usage.data.apps : [];
  const allGroups = groupApps(data.projects, apps);
  const groups = allGroups.filter((g) => !g.internal);
  const internal = allGroups.filter((g) => g.internal);

  return (
    <Page>
      <PageHead title={title} intro={t("appsPage.intro")} />
      <div className={styles.body}>
        {!data.apps.ok ? <PartUnavailable /> : null}
        {allGroups.length === 0 && data.apps.ok ? (
          <div className="max-w-[720px]">
            <Empty icon={Smartphone} title={t("appsPage.emptyTitle")} text={t("appsPage.emptyText")} />
          </div>
        ) : null}

        {groups.map((group, gi) => {
          const cards = cardsOf(group);
          return (
            <section key={group.key} id={group.slug} className={`${gi === 0 ? "" : styles.section} ${sorted.anchor}`} aria-labelledby={`${group.slug}-naslov`}>
              <SectionHead
                id={`${group.slug}-naslov`}
                title={group.name}
                text={
                  group.projects.length > 0 ? (
                    <>
                      {t("appsPage.project")}:{" "}
                      {group.projects.map((project, i) => {
                        // gleicher Anzeigename (z. B. „Name im Panel“ für iPhone und Android): nach Plattform benennen
                        const same = group.projects.filter((p) => projectName(p) === projectName(project)).length > 1;
                        const label = same ? t(`appCard.platform.${project.type === "ios_app" ? "ios" : "android"}`) : projectName(project);
                        return (
                          <span key={project.id}>
                            {i > 0 ? ", " : ""}
                            <Link href={`/projekti/${project.id}`} className="site-prose-link">
                              {label}
                            </Link>
                          </span>
                        );
                      })}
                    </>
                  ) : undefined
                }
              />
              {group.nextSteps.length > 0 ? (
                <div className={`${styles.grid} mb-[var(--gap)]`}>
                  {group.nextSteps.map((step) => (
                    <Card key={step.text} level={2} label={p("next")} tone={step.waitingFor === "customer" ? "accent" : undefined}>
                      <p className={styles.nextText}>{step.text}</p>
                      <p className={`${styles.who} mt-3`} data-side={step.waitingFor}>
                        <span className={styles.whoDot} aria-hidden="true" />
                        <span>{p(`waiting.${step.waitingFor}`)}</span>
                        {step.dueDate ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{p("due", { date: dayShort(step.dueDate, lang) })}</span>
                          </>
                        ) : null}
                      </p>
                    </Card>
                  ))}
                </div>
              ) : null}
              <div className={styles.grid}>
                {cards.map((app) => (
                  <AppCard
                    key={app.appId}
                    app={app}
                    usage={usage.find((u) => u.appId === app.appId) ?? null}
                    lang={lang}
                    days={30}
                    now={now}
                    single={cards.length === 1}
                    title={group.name}
                  />
                ))}
              </div>
            </section>
          );
        })}

        {internal.length > 0 ? (
          <section id="interne" className={`${groups.length > 0 ? styles.section : ""} ${sorted.anchor}`} aria-labelledby="interne-naslov">
            <SectionHead id="interne-naslov" title={t("sections.internal")} text={t("sections.internalIntro")} />
            <ul className={styles.grid}>
              {internal.map((group) => (
                <InternalAppTile key={group.key} group={group} lang={lang} single={internal.length === 1} />
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </Page>
  );
}
