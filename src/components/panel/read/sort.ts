import type {
  AppStoreInfo,
  AppStoreState,
  PortalApp,
  PortalProject,
  PortalUptime,
  PortalWebsites,
  ProjectType,
} from "@/server/cc/types";

/**
 * Ordnen für Kunden ohne Technik-Wissen: Sajtovi · Aplikacije · Sistem u pozadini.
 * Reine Funktionen ohne Oberfläche, damit sie sich prüfen lassen. Fehlen Angaben des Control
 * Centers (⏳ group, store, kind), wird vorsichtig abgeleitet – nie etwas behauptet.
 */

export type Area = "sites" | "apps" | "system";

/** Name für den Kunden: „Name im Panel“ (von Leo gepflegt), sonst der Projektname. */
export function projectName(project: Pick<PortalProject, "name" | "customerName">): string {
  return project.customerName?.trim() || project.name;
}

export function projectArea(type: ProjectType): Area {
  if (type === "website" || type === "web_app") return "sites";
  if (type === "ios_app" || type === "android_app") return "apps";
  return "system";
}

/** Erklärsatz je Art der Hintergrund-Technik */
export type SystemKind = "api" | "database" | "software";
export function systemKind(type: ProjectType): SystemKind {
  if (type === "api") return "api";
  if (type === "database") return "database";
  return "software";
}

// ---- Store-Weg ----------------------------------------------------------------------------------

/**
 * Sichtbare Schritte je Plattform. App Store: fünf (mit Prüfung durch Apple). Google Play meldet die
 * Prüfung nicht – dort geht es vom Test direkt zur (gestaffelten) Veröffentlichung, also vier Schritte.
 * rejected steht auf der Prüfung (bei Google auf dem Test), removed auf „U prodavnici“ (mit Hinweis).
 */
export const STORE_STEPS = ["development", "testing", "in_review", "approved", "live"] as const;
export type StoreStep = (typeof STORE_STEPS)[number];
const ANDROID_STEPS: readonly StoreStep[] = ["development", "testing", "approved", "live"];

export function storeSteps(platform: "ios" | "android" = "ios"): readonly StoreStep[] {
  return platform === "android" ? ANDROID_STEPS : STORE_STEPS;
}

export function storeStepIndex(state: AppStoreState, platform: "ios" | "android" = "ios"): number {
  const steps = storeSteps(platform);
  if (state === "rejected" || state === "in_review") return steps.indexOf(platform === "android" ? "testing" : "in_review");
  if (state === "removed") return steps.indexOf("live");
  return steps.indexOf(state);
}

/** Store-Angaben der App; ohne `store` aus `published` abgeleitet. */
export function storeOf(app: PortalApp): AppStoreInfo {
  if (app.store) return app.store;
  return app.published
    ? { state: "live", since: null, version: app.version, releaseAt: null, liveVersion: app.version, liveSince: null }
    : { state: "testing", since: null, version: app.version, releaseAt: null, liveVersion: null, liveSince: null };
}

/** Ein Update ist unterwegs: eine Version ist im Store, eine neuere wird geprüft oder ist freigegeben. */
export function isUpdate(store: AppStoreInfo): boolean {
  return (
    store.liveVersion !== null &&
    store.version !== null &&
    store.version !== store.liveVersion &&
    (store.state === "in_review" || store.state === "approved" || store.state === "rejected" || store.state === "testing")
  );
}

/** Ton der Anzeige je Zustand (live wie „Uživo“ bei Projekten, Freigabe als gute Nachricht) */
export function storeTone(state: AppStoreState): "ok" | "warn" | "none" | "dark" {
  if (state === "live") return "dark";
  if (state === "approved") return "ok";
  if (state === "rejected" || state === "removed") return "warn";
  return "none";
}

// ---- App-Gruppen --------------------------------------------------------------------------------

const PLATFORM_WORDS = /\s*(?:[([]\s*(?:ios|iphone|ipad|android)\s*[)\]]|[-–—:|·]\s*(?:ios|iphone|ipad|android)|\b(?:ios|iphone|android)\b)\s*$/i;

/** Name ohne Plattform-Zusatz: „Go4Y App (iOS)“ → „Go4Y App“, „Shop – Android“ → „Shop“. */
export function baseAppName(name: string): string {
  let out = name.trim();
  for (let i = 0; i < 2; i += 1) {
    const next = out.replace(PLATFORM_WORDS, "").trim();
    if (next === out || next === "") break;
    out = next;
  }
  return out || name.trim();
}

export function slugOf(name: string): string {
  const map: Record<string, string> = { č: "c", ć: "c", š: "s", ž: "z", đ: "dj", ä: "ae", ö: "oe", ü: "ue", ß: "ss" };
  const slug = name
    .toLowerCase()
    .replace(/[čćšžđäöüß]/g, (ch) => map[ch] ?? ch)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "aplikacija";
}

export interface AppGroup {
  key: string;
  name: string;
  /** Anker auf /aplikacije – eindeutig je Kunde */
  slug: string;
  projects: PortalProject[];
  /** iOS zuerst, dann Android */
  apps: PortalApp[];
  /** nächste Schritte der Projekte, gleicher Text nur einmal */
  nextSteps: NonNullable<PortalProject["nextStep"]>[];
  /** interne App (nur für den Kunden, nie im Store) – eigener Abschnitt ohne Store-Weg */
  internal: boolean;
}

const INTERNAL_NAME = /(^|[^\p{L}])(admin|intern\p{L}*|internal)([^\p{L}]|$)/iu;

/**
 * Ist die App intern? Ausdrücklich gesetzt (Projekt `internal`, App `distribution`) gilt; sonst Name mit
 * „Admin“/„intern…“ (z. B. „Go4Y Admin“ – eine App nur für den Inhaber, sie wird nirgends veröffentlicht).
 */
export function isInternalApp(name: string, projects: readonly PortalProject[], apps: readonly PortalApp[]): boolean {
  const flags = [
    ...projects.map((p) => (p.internal === true ? true : p.internal === false ? false : null)),
    ...apps.map((a) => (a.distribution === "internal" ? true : a.distribution === "store" ? false : null)),
  ].filter((f): f is boolean => f !== null);
  if (flags.length > 0) return flags.includes(true);
  return [name, ...projects.map((p) => p.name), ...apps.map((a) => a.name)].some((n) => INTERNAL_NAME.test(n));
}

/** Schlüssel einer Gruppe: Name ohne Plattform, Groß-/Kleinschreibung und Satzzeichen egal (wie im Control Center). */
const keyOf = (name: string) =>
  baseAppName(name)
    .toLocaleLowerCase("sr-Latn")
    .replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Gruppiert App-Projekte und Apps: iPhone und Android derselben App gehören zusammen.
 * Schlüssel: `app.group` → sonst Projektname ohne Plattform → sonst App-Name ohne Plattform.
 */
export function groupApps(projects: readonly PortalProject[], apps: readonly PortalApp[]): AppGroup[] {
  const appProjects = projects.filter((p) => projectArea(p.type) === "apps");
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const groups = new Map<string, { name: string; projects: PortalProject[]; apps: PortalApp[] }>();
  const order: string[] = [];

  const add = (key: string, name: string) => {
    let g = groups.get(key);
    if (!g) {
      g = { name, projects: [], apps: [] };
      groups.set(key, g);
      order.push(key);
    }
    return g;
  };

  // 1. Gruppe je Projekt: über die Gruppe seiner Apps, sonst über den Namen
  const projectKey = new Map<string, string>();
  for (const project of appProjects) {
    const named = apps.find((a) => a.projectId === project.id && a.group)?.group ?? null;
    const name = named ?? baseAppName(projectName(project));
    const key = keyOf(name);
    projectKey.set(project.id, key);
    add(key, name).projects.push(project);
  }

  // 2. Apps dazu
  for (const app of apps) {
    const project = app.projectId ? projectById.get(app.projectId) : undefined;
    if (project && projectArea(project.type) !== "apps") continue; // App hängt an einem anderen Projekt: dort zeigen
    const key = app.group ? keyOf(app.group) : project ? projectKey.get(project.id)! : keyOf(app.name);
    add(key, app.group ?? (project ? baseAppName(projectName(project)) : baseAppName(app.name))).apps.push(app);
  }

  const used = new Set<string>();
  return order.map((key) => {
    const g = groups.get(key)!;
    let slug = slugOf(g.name);
    for (let n = 2; used.has(slug); n += 1) slug = `${slugOf(g.name)}-${n}`;
    used.add(slug);
    const seen = new Set<string>();
    const nextSteps = g.projects
      .map((p) => p.nextStep)
      .filter((s): s is NonNullable<PortalProject["nextStep"]> => s !== null)
      .filter((s) => (seen.has(s.text.trim()) ? false : (seen.add(s.text.trim()), true)));
    return {
      key,
      name: g.name,
      slug,
      projects: g.projects,
      apps: [...g.apps].sort((a, b) => (a.platform === b.platform ? 0 : a.platform === "ios" ? -1 : 1)),
      nextSteps,
      internal: isInternalApp(g.name, g.projects, g.apps),
    };
  });
}

// ---- Monitore -----------------------------------------------------------------------------------

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const sameHost = (a: string | null, b: string | null) => a !== null && b !== null && a === b.toLowerCase().replace(/^www\./, "");

type Monitor = PortalUptime["monitors"][number];

/** Website oder Technik im Hintergrund: kind → Projekt → Host einer Website → sonst Technik. */
export function monitorKind(
  monitor: Monitor,
  projects: readonly PortalProject[],
  websites: readonly PortalWebsites["items"][number][] = [],
): "website" | "system" {
  if (monitor.kind === "website" || monitor.kind === "system") return monitor.kind;
  const project = monitor.projectId ? projects.find((p) => p.id === monitor.projectId) : undefined;
  if (project) return projectArea(project.type) === "sites" ? "website" : "system";
  const host = hostOf(monitor.url);
  if (websites.some((w) => sameHost(host, w.domain))) return "website";
  const byDomain = projects.find((p) => p.domain && sameHost(host, p.domain));
  if (byDomain) return projectArea(byDomain.type) === "sites" ? "website" : "system";
  return "system";
}

/** Monitor eines Projekts: über projectId, sonst über die Domain. */
export function monitorOf(project: PortalProject, monitors: readonly Monitor[]): Monitor | null {
  const byId = monitors.find((m) => m.projectId === project.id);
  if (byId) return byId;
  if (!project.domain) return null;
  return monitors.find((m) => sameHost(hostOf(m.url), project.domain)) ?? null;
}

export interface SystemInfo {
  monitor: Monitor | null;
  status: "up" | "down" | "unknown";
  /** jüngster Ausfall im Zeitraum (läuft er noch: endedAt null) */
  last: PortalUptime["incidents"][number] | null;
}

/** Stand der Technik im Hintergrund für eine Karte: Monitor, „läuft / gestört / ohne Prüfung“, letzter Ausfall. */
export function systemInfo(project: PortalProject, uptime: Pick<PortalUptime, "monitors" | "incidents">): SystemInfo {
  const monitor = monitorOf(project, uptime.monitors);
  if (!monitor) return { monitor: null, status: "unknown", last: null };
  const mine = uptime.incidents.filter((i) => i.monitor === monitor.name).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { monitor, status: monitorStatus(monitor, uptime.incidents), last: mine[0] ?? null };
}

/** Stand eines Monitors jetzt: läuft ein Ausfall (ohne Ende), ist er gestört. */
export function monitorStatus(monitor: Monitor, incidents: PortalUptime["incidents"]): "up" | "down" | "unknown" {
  if (incidents.some((i) => i.monitor === monitor.name && i.endedAt === null)) return "down";
  return monitor.uptimePercent === null ? "unknown" : "up";
}

// ---- Länder der Bewertungen -----------------------------------------------------------------------

/** App Store liefert ISO-3166 mit drei Buchstaben; Intl.DisplayNames braucht zwei. Übliche Länder genügen. */
const ALPHA3: Record<string, string> = {
  MNE: "ME", SRB: "RS", HRV: "HR", BIH: "BA", MKD: "MK", ALB: "AL", SVN: "SI", XKX: "XK", KOS: "XK",
  DEU: "DE", AUT: "AT", CHE: "CH", ITA: "IT", FRA: "FR", GBR: "GB", IRL: "IE", USA: "US", CAN: "CA", AUS: "AU",
  RUS: "RU", UKR: "UA", BLR: "BY", TUR: "TR", NLD: "NL", BEL: "BE", LUX: "LU", POL: "PL", CZE: "CZ", SVK: "SK",
  HUN: "HU", ROU: "RO", BGR: "BG", GRC: "GR", CYP: "CY", MLT: "MT", ESP: "ES", PRT: "PT", SWE: "SE", NOR: "NO",
  DNK: "DK", FIN: "FI", ISL: "IS", EST: "EE", LVA: "LV", LTU: "LT", ISR: "IL", ARE: "AE", SAU: "SA", CHN: "CN",
  JPN: "JP", KOR: "KR", IND: "IN", BRA: "BR", MEX: "MX", ARG: "AR", ZAF: "ZA", EGY: "EG", KAZ: "KZ", GEO: "GE",
  ARM: "AM", AZE: "AZ", MDA: "MD",
};

/** Landesname in der Sprache der Seite – unbekannter Code: null (dann lieber gar nichts anzeigen). */
export function countryName(code: string | null, locale: string): string | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  const two = upper.length === 2 ? upper : ALPHA3[upper];
  if (!two) return null;
  try {
    const name = new Intl.DisplayNames([locale], { type: "region" }).of(two);
    return name && name !== two ? name : null;
  } catch {
    return null;
  }
}
