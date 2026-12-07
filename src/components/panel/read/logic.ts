import { compare, type Trend } from "@/components/charts/number";
import type {
  PortalActivity,
  PortalFeatures,
  PortalOverview,
  PortalUptime,
  PortalVisitors,
} from "@/server/cc/types";
import { daysBetween, localDay, minutesBetween } from "./dates";

/**
 * Rechnen und Einordnen für die lesenden Bereiche – ohne Oberfläche, damit es sich prüfen lässt.
 * Grundregel: `null` heißt „nicht eingerichtet / keine Daten“ und wird nie zu 0.
 */

export type Tone = "ok" | "warn" | "bad" | "none";

// ---- Erreichbarkeit ---------------------------------------------------------------------------

/** Minuten ohne Erreichbarkeit, die ein Prozentwert über einen Zeitraum bedeutet (99,9 % in 30 Tagen ≈ 43). */
export function downtimeMinutes(uptimePercent: number, days: number): number {
  const share = Math.min(100, Math.max(0, uptimePercent)) / 100;
  return Math.round((1 - share) * days * 1440);
}

/** Einordnung eines Tages bzw. Zeitraums: volle Erreichbarkeit, kurzer Ausfall, längerer Ausfall, keine Daten. */
export function uptimeTone(percent: number | null): Tone {
  if (percent === null || !Number.isFinite(percent)) return "none";
  if (percent >= 99.99) return "ok";
  return percent >= 99 ? "warn" : "bad";
}

/** Ein Ausfall mit Beginn und Dauer; läuft er noch, zählt die Dauer bis jetzt. */
export interface IncidentView {
  monitor: string;
  startedAt: string;
  endedAt: string | null;
  ongoing: boolean;
  /** null = Dauer unbekannt */
  minutes: number | null;
}

export function incidentViews(incidents: PortalUptime["incidents"], now: number): IncidentView[] {
  return incidents
    .map((incident) => {
      const ongoing = incident.endedAt === null;
      const minutes = ongoing
        ? minutesBetween(incident.startedAt, now)
        : (incident.minutes ?? minutesBetween(incident.startedAt, incident.endedAt ?? incident.startedAt));
      return { monitor: incident.monitor, startedAt: incident.startedAt, endedAt: incident.endedAt, ongoing, minutes };
    })
    .sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || b.startedAt.localeCompare(a.startedAt));
}

/** Summe der Ausfallminuten eines Monitors im Zeitraum (nur bekannte Dauern). */
export function downtimeOf(incidents: readonly IncidentView[], monitor: string): { count: number; minutes: number } {
  const mine = incidents.filter((i) => i.monitor === monitor);
  return { count: mine.length, minutes: mine.reduce((sum, i) => sum + (i.minutes ?? 0), 0) };
}

// ---- Ablaufdaten ------------------------------------------------------------------------------

/**
 * Resttage; negativ = schon vorbei. Ein Tag (`JJJJ-MM-TT`) zählt in Kalendertagen ab heute (Zeit von
 * Montenegro), ein Zeitpunkt in vollen Tagen ab jetzt – so wie das Control Center die Resttage nennt.
 */
export function daysLeft(target: string | null, now: number): number | null {
  if (!target) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    const today = localDay(now);
    return today ? daysBetween(today, target) : null;
  }
  const at = Date.parse(target);
  return Number.isNaN(at) ? null : Math.floor((at - now) / 86_400_000);
}

/** wie im Control Center: Hinweis ab 14 Tagen */
export const EXPIRY_WARN_DAYS = 14;

export function expiryTone(days: number | null): Tone {
  if (days === null) return "none";
  if (days < 0) return "bad";
  return days <= EXPIRY_WARN_DAYS ? "warn" : "ok";
}

// ---- Ladezeit-Noten (PageSpeed, 0–100) --------------------------------------------------------

export function scoreTone(score: number | null): Tone {
  if (score === null || !Number.isFinite(score)) return "none";
  if (score >= 90) return "ok";
  return score >= 50 ? "warn" : "bad";
}

// ---- Startseite -------------------------------------------------------------------------------

export type WaitingKind = "offers" | "approvals" | "messages";
export interface WaitingItem {
  kind: WaitingKind;
  count: number;
  href: string;
}

/**
 * „Čeka na tebe“: offene Angebote, offene Freigaben, ungelesene Nachrichten – nur wenn der Kunde
 * den Bereich hat (features) und die Zahl größer als 0 ist.
 */
export function waitingItems(overview: PortalOverview, features: PortalFeatures | null): WaitingItem[] {
  if (!features) return [];
  const items: WaitingItem[] = [];
  const offers = overview.offers?.openCount ?? 0;
  const approvals = overview.approvals?.pendingCount ?? 0;
  const unread = overview.chat?.unread ?? 0;
  if (features.offers && offers > 0) items.push({ kind: "offers", count: offers, href: "/ponude-i-racuni" });
  if (features.approvals && approvals > 0) items.push({ kind: "approvals", count: approvals, href: "/odobrenja" });
  if (features.chat && unread > 0) items.push({ kind: "messages", count: unread, href: "/poruke" });
  return items;
}

export type VisitorsSummary =
  | { state: "off" }
  | {
      state: "on";
      today: number;
      last7Days: number;
      last30Days: number;
      change: { trend: Trend; percent: number | null; diff: number };
      euExcluded: boolean;
    };

/** Besucher im Überblick. `null` (keine Zählung) bleibt „off“ – nie 0. */
export function visitorsSummary(visitors: PortalOverview["visitors"]): VisitorsSummary {
  if (!visitors) return { state: "off" };
  return {
    state: "on",
    today: visitors.today,
    last7Days: visitors.last7Days,
    last30Days: visitors.last30Days,
    change: compare(visitors.last7Days, visitors.previous7Days),
    euExcluded: visitors.euExcluded,
  };
}

/** Besuche je Tag über alle Websites des Kunden (für die kleine Linie auf der Startseite). */
export function visitsPerDay(visitors: PortalVisitors): Array<{ day: string; visits: number }> {
  const byDay = new Map<string, number>();
  for (const site of visitors.sites) {
    for (const d of site.daily) byDay.set(d.day, (byDay.get(d.day) ?? 0) + d.visits);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, visits]) => ({ day, visits }));
}

// ---- Zahlen aus dem Geschäft ------------------------------------------------------------------

/** Schlüssel, die das Panel selbst übersetzt; alles andere erscheint mit dem mitgelieferten Namen. */
export const KNOWN_METRICS = ["rides", "orders", "fault_reports", "requests"] as const;
export type KnownMetric = (typeof KNOWN_METRICS)[number];

export function isKnownMetric(key: string): key is KnownMetric {
  return (KNOWN_METRICS as readonly string[]).includes(key);
}

export function metricsOf(activity: PortalActivity, projectId: string): PortalActivity["projects"][number]["metrics"] {
  return activity.projects.find((p) => p.projectId === projectId)?.metrics ?? [];
}

// ---- Besucher ---------------------------------------------------------------------------------

/** Seiten je Besuch; null, wenn es keine Besuche gab (kein „0“). */
export function pagesPerVisit(visits: number, pageViews: number): number | null {
  return visits > 0 ? pageViews / visits : null;
}

/** Durchschnitt je Tag über die Reihe; null bei leerer Reihe. */
export function averagePerDay(values: readonly number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
