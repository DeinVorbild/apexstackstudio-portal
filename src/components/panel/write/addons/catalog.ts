import type { ProjectType } from "@/server/cc/types";

/**
 * Katalog „Dodaci i izmjene“ – fest im Panel. Quelle der Einträge ist allein der Abschnitt
 * „Dodaci“ der Preisliste (Webseite /SEO/marketing/cjenovnik/cjenovnik.md), dazu „Izmjena“ und
 * die Einträge für Apps. Hier stehen bewusst KEINE Preise: Den Preis nennt Leo im Angebot.
 *
 * Titel und Beschreibung je Sprache stehen in src/messages/<sprache>.addons.json unter
 * `addons.catalog.<code>`, das Bild je Eintrag in ./AddonArt.tsx. Der `code` ist die Kennung, die
 * mit der Anfrage an das Control Center geht (Form: ^[a-z0-9-]{2,40}$) – einmal vergeben, nie
 * umbenennen.
 */

export const ADDON_CODES = [
  "extra-language",
  "extra-page",
  "contact-form",
  "qr-menu",
  "editor",
  "copywriting",
  "google-profile",
  "logo-pack",
  "qr-poster",
  "social-start",
  "booking-embed",
  "site-change",
  "app-feature",
  "app-change",
  "app-language",
  "other",
] as const;

export type AddonCode = (typeof ADDON_CODES)[number];

/** Für welche Art von Projekt ein Eintrag gedacht ist */
export type AddonScope = "website" | "app" | "both";
/** Art eines Projekts aus Sicht des Katalogs; any = unbekannt → alles zeigen */
export type ProjectKind = "website" | "app" | "any";
/** kurzer Hinweis am Eintrag (Text: addons.hint.<id>) */
export type AddonHint = "plus";

export interface AddonEntry {
  code: AddonCode;
  scope: AddonScope;
  /** ohne Beschreibung des Kunden lässt sich kein Angebot schreiben („Nešto drugo“, jede „Izmjena“, neue Funktion) */
  noteRequired: boolean;
  hint: AddonHint | null;
}

const entry = (code: AddonCode, scope: AddonScope, options: { noteRequired?: boolean; hint?: AddonHint } = {}): AddonEntry => ({
  code,
  scope,
  noteRequired: options.noteRequired ?? false,
  hint: options.hint ?? null,
});

/** Reihenfolge = Reihenfolge der Kacheln */
export const ADDON_CATALOG: readonly AddonEntry[] = [
  entry("extra-language", "website"),
  entry("extra-page", "website"),
  entry("contact-form", "website"),
  entry("qr-menu", "website"),
  entry("editor", "website", { hint: "plus" }),
  entry("copywriting", "website"),
  entry("google-profile", "website"),
  entry("logo-pack", "website"),
  entry("qr-poster", "website"),
  entry("social-start", "website"),
  entry("booking-embed", "website"),
  entry("site-change", "website", { noteRequired: true }),
  entry("app-feature", "app", { noteRequired: true }),
  entry("app-change", "app", { noteRequired: true }),
  entry("app-language", "app"),
  entry("other", "both", { noteRequired: true }),
];

/** Form der Kennung, wie das Control Center sie annimmt */
export const ADDON_CODE_PATTERN = /^[a-z0-9-]{2,40}$/;

const BY_CODE = new Map<string, AddonEntry>(ADDON_CATALOG.map((e) => [e.code, e]));

export function isAddonCode(value: unknown): value is AddonCode {
  return typeof value === "string" && BY_CODE.has(value);
}

export function addonEntry(code: AddonCode): AddonEntry {
  const found = BY_CODE.get(code);
  if (!found) throw new Error(`unbekannter Katalog-Eintrag: ${code}`);
  return found;
}

/** Website (auch Web-App) oder App; alles andere (Server, Datenbank, Software, unbekannt) → any. */
export function projectKind(type: ProjectType | string | null | undefined): ProjectKind {
  if (type === "website" || type === "web_app") return "website";
  if (type === "ios_app" || type === "android_app") return "app";
  return "any";
}

/** Passt der Eintrag zu dieser Art von Projekt? Bei unbekannter Art passt alles. */
export function addonAllowed(code: AddonCode, kind: ProjectKind): boolean {
  const scope = addonEntry(code).scope;
  return kind === "any" || scope === "both" || scope === kind;
}

/** Die Kacheln für ein Projekt dieser Art, in fester Reihenfolge. */
export function addonsFor(kind: ProjectKind): AddonEntry[] {
  return ADDON_CATALOG.filter((e) => addonAllowed(e.code, kind));
}

/** Braucht diese Auswahl eine Beschreibung des Kunden? */
export function noteRequired(codes: readonly AddonCode[]): boolean {
  return codes.some((code) => addonEntry(code).noteRequired);
}
