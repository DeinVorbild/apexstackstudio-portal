import { loadOverview } from "@/components/panel/read/data";
import { OverviewView } from "@/components/panel/read/OverviewView";
import { projectArea } from "@/components/panel/read/sort";
import { panelContext } from "@/server/panel";

/**
 * Pregled: Begrüßung, Ampel, „Čeka na tebe“, Kennzahlen, Projekte, Rechnungen und Termine.
 * Alle Daten kommen über die Datenschicht des angemeldeten Kontos (/overview, /projects, dazu
 * /websites, /apps und /visitors, soweit der Kunde diese Bereiche hat).
 */
export default async function HomePage() {
  const { user, panel, me } = await panelContext();
  const features = me.ok ? me.data.features : null;
  // Status der Technik im Hintergrund nur laden, wenn es sie bei diesem Kunden gibt
  const hasSystem = me.ok && me.data.projects.some((p) => projectArea(p.type) === "system");
  const data = await loadOverview(panel, features, { hasSystem });
  return <OverviewView user={user} features={features} data={data} now={Date.now()} />;
}
