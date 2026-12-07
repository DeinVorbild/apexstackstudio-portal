/**
 * Bereiche des Panels – eine Liste für die seitliche Navigation (Bildschirm), die untere Leiste
 * (Handy) und die Prüfung „gibt es diesen Bereich für diesen Kunden?“.
 *
 * Welche Bereiche erscheinen, bestimmen die `features` aus /me. Etappe 2 und 3 hängen sich hier
 * ein: Die Seite unter `href` ersetzt dann ihren Platzhalter – an dieser Liste ändert sich nichts.
 */

/** nur was die Navigation braucht – passt zu PortalFeatures aus src/server/cc/types.ts */
export interface NavFeatures {
  apps: boolean;
  visitors: boolean;
  uptime: boolean;
  domains: boolean;
  invoices: boolean;
  reports: boolean;
  chat: boolean;
  files: boolean;
  offers: boolean;
  approvals: boolean;
  /** „Dodaci“ – fehlt, solange das Control Center den Schalter nicht kennt (= aus) */
  requests?: boolean;
  /** „Prijava greške“ – fehlt, solange das Control Center den Schalter nicht kennt (= aus) */
  issues?: boolean;
  /** „E-pošta“ – fehlt bei einem älteren Control Center (= aus) */
  mail?: boolean;
}

export type NavId =
  | "overview"
  | "apps"
  | "visitors"
  | "uptime"
  | "messages"
  | "mail"
  | "files"
  | "addons"
  | "issues"
  | "billing"
  | "approvals"
  | "reports"
  | "domains"
  | "settings";

export interface NavSection {
  id: NavId;
  href: string;
  /** erscheint der Bereich für diesen Kunden? */
  enabled: (features: NavFeatures) => boolean;
}

const always = () => true;

/** Reihenfolge = Reihenfolge in der seitlichen Navigation */
export const NAV_SECTIONS: readonly NavSection[] = [
  { id: "overview", href: "/", enabled: always },
  { id: "apps", href: "/aplikacije", enabled: (f) => f.apps },
  { id: "visitors", href: "/posjete", enabled: (f) => f.visitors },
  { id: "uptime", href: "/dostupnost", enabled: (f) => f.uptime },
  { id: "messages", href: "/poruke", enabled: (f) => f.chat },
  { id: "mail", href: "/e-posta", enabled: (f) => f.mail === true },
  { id: "files", href: "/fajlovi", enabled: (f) => f.files },
  { id: "addons", href: "/dodaci", enabled: (f) => f.requests === true },
  { id: "issues", href: "/greske", enabled: (f) => f.issues === true },
  { id: "billing", href: "/ponude-i-racuni", enabled: (f) => f.offers || f.invoices },
  { id: "approvals", href: "/odobrenja", enabled: (f) => f.approvals },
  { id: "reports", href: "/izvjestaji", enabled: (f) => f.reports },
  { id: "domains", href: "/domeni", enabled: (f) => f.domains },
  { id: "settings", href: "/podesavanja", enabled: always },
];

/** Am Handy passen vier Bereiche plus „Više“ in die untere Leiste – in dieser Rangfolge. */
const TABBAR_PRIORITY: readonly NavId[] = [
  "overview",
  "messages",
  "mail",
  "apps",
  "billing",
  "addons",
  "issues",
  "approvals",
  "visitors",
  "uptime",
  "files",
  "reports",
  "domains",
  "settings",
];

/** Bereiche für diesen Kunden. Ohne `features` (Daten gerade nicht erreichbar) nur Überblick und Einstellungen. */
export function sectionsFor(features: NavFeatures | null): NavSection[] {
  return NAV_SECTIONS.filter((s) => (features ? s.enabled(features) : s.id === "overview" || s.id === "settings"));
}

export function sectionById(id: NavId): NavSection {
  const section = NAV_SECTIONS.find((s) => s.id === id);
  if (!section) throw new Error(`unbekannter Bereich: ${id}`);
  return section;
}

/** Aufteilung für die untere Leiste: bis zu fünf Bereiche direkt, sonst vier und der Rest unter „Više“. */
export function tabbarSplit<T extends { id: NavId }>(items: T[]): { main: T[]; more: T[] } {
  if (items.length <= 5) return { main: items, more: [] };
  const ranked = [...items].sort((a, b) => TABBAR_PRIORITY.indexOf(a.id) - TABBAR_PRIORITY.indexOf(b.id));
  const main = ranked.slice(0, 4);
  return { main, more: items.filter((item) => !main.includes(item)) };
}

/** Ist dieser Bereich für die Adresse `pathname` der aktive? Projektseiten gehören zum Überblick. */
export function isActive(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/projekti");
  return pathname === href || pathname.startsWith(`${href}/`);
}
