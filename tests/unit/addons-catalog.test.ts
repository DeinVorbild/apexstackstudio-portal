import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADDON_CATALOG,
  ADDON_CODE_PATTERN,
  ADDON_CODES,
  addonAllowed,
  addonsFor,
  isAddonCode,
  noteRequired,
  projectKind,
} from "@/components/panel/write/addons/catalog";
import { addonTitle } from "@/components/panel/write/addons/titles";
import {
  REQUEST_FILES_MAX,
  REQUEST_ITEMS_MAX,
  REQUEST_NOTE_MAX,
  isRequestId,
} from "@/components/panel/write/rules";
import { NAV_SECTIONS, sectionById, sectionsFor, tabbarSplit, type NavFeatures } from "@/lib/nav";
import deAddons from "@/messages/de.addons.json";
import deBase from "@/messages/de.json";
import deRead from "@/messages/de.read.json";
import deWrite from "@/messages/de.write.json";
import enAddons from "@/messages/en.addons.json";
import enBase from "@/messages/en.json";
import enRead from "@/messages/en.read.json";
import enWrite from "@/messages/en.write.json";
import meAddons from "@/messages/me.addons.json";
import meBase from "@/messages/me.json";
import meRead from "@/messages/me.read.json";
import meWrite from "@/messages/me.write.json";

/**
 * „Dodaci“: der feste Katalog (Kennungen, Art des Projekts, Pflicht-Beschreibung), seine Texte in
 * drei Sprachen (vollständig, ohne Preise, richtige Anrede), die Regeln und die Navigation.
 */

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const where = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[where] = value;
    else Object.assign(out, flatten(value, where));
  }
  return out;
}

const LANGS = ["me", "en", "de"] as const;
const files = { me: meAddons, en: enAddons, de: deAddons };
const texts = { me: flatten(meAddons), en: flatten(enAddons), de: flatten(deAddons) };

function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1] ?? "").filter((n) => !["one", "few", "other"].includes(n)))].sort();
}

/** Ganze Wörter – auch mit č, ć, š, ž, đ (das \b von JavaScript kennt nur ASCII-Buchstaben). */
function words(alternatives: string, flags = ""): RegExp {
  return new RegExp(`(?<!\\p{L})(${alternatives})(?!\\p{L})`, `u${flags}`);
}

function tags(text: string): string[] {
  return [...new Set([...text.matchAll(/<(\w+)>/g)].map((m) => m[1] ?? ""))].sort();
}

describe("Katalog: Einträge und Regeln", () => {
  it("Kennungen sind eindeutig, haben die vereinbarte Form und stehen in fester Reihenfolge", () => {
    const codes = ADDON_CATALOG.map((e) => e.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toEqual([...ADDON_CODES]);
    for (const code of codes) expect(code, code).toMatch(ADDON_CODE_PATTERN);
    expect(ADDON_CODE_PATTERN.source).toBe("^[a-z0-9-]{2,40}$");
    // genau die vereinbarten Einträge – einmal vergeben, nie umbenennen
    expect(codes).toEqual([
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
    ]);
  });

  it("Art des Projekts: Website bzw. App; alles andere und Unbekanntes zeigt den ganzen Katalog", () => {
    expect(projectKind("website")).toBe("website");
    expect(projectKind("web_app")).toBe("website");
    expect(projectKind("ios_app")).toBe("app");
    expect(projectKind("android_app")).toBe("app");
    for (const other of ["api", "database", "software", "other", "neu", "", null, undefined]) expect(projectKind(other)).toBe("any");

    const website = addonsFor("website").map((e) => e.code);
    const app = addonsFor("app").map((e) => e.code);
    expect(website).toEqual(["extra-language", "extra-page", "contact-form", "qr-menu", "editor", "copywriting", "google-profile", "logo-pack", "qr-poster", "social-start", "booking-embed", "site-change", "other"]);
    expect(app).toEqual(["app-feature", "app-change", "app-language", "other"]);
    expect(addonsFor("any").map((e) => e.code)).toEqual([...ADDON_CODES]);
    expect(addonAllowed("qr-menu", "app")).toBe(false);
    expect(addonAllowed("app-language", "website")).toBe(false);
    expect(addonAllowed("other", "app") && addonAllowed("other", "website") && addonAllowed("qr-menu", "any")).toBe(true);
  });

  it("Beschreibung ist Pflicht bei „Nešto drugo“, jeder „Izmjena“ und einer neuen Funktion – sonst freiwillig", () => {
    expect(ADDON_CATALOG.filter((e) => e.noteRequired).map((e) => e.code)).toEqual(["site-change", "app-feature", "app-change", "other"]);
    expect(noteRequired(["qr-menu", "extra-language"])).toBe(false);
    expect(noteRequired(["qr-menu", "other"])).toBe(true);
    expect(noteRequired(["site-change"])).toBe(true);
    expect(noteRequired([])).toBe(false);
    // nur der Uređivač trägt einen Hinweis („uz plan PLUS“)
    expect(ADDON_CATALOG.filter((e) => e.hint).map((e) => [e.code, e.hint])).toEqual([["editor", "plus"]]);
  });

  it("nur bekannte Kennungen gelten; Grenzen wie in der Vorgabe", () => {
    expect(isAddonCode("qr-menu")).toBe(true);
    for (const bad of ["QR-MENU", "qr_menu", "", "toString", "constructor", "__proto__", 7, null, undefined, ["qr-menu"]]) expect(isAddonCode(bad)).toBe(false);
    expect([REQUEST_ITEMS_MAX, REQUEST_NOTE_MAX, REQUEST_FILES_MAX]).toEqual([8, 2000, 10]);
    for (const ok of ["Z-1004", "9f0c1d2e-0000-4000-8000-000000000001", "a", "x".repeat(64), "A_b-9"]) expect(isRequestId(ok)).toBe(true);
    for (const bad of ["", "x".repeat(65), "a/b", "..", "Z 1", "Z-1?x", "ž", 7, null]) expect(isRequestId(bad)).toBe(false);
  });

  it("zu jedem Eintrag gibt es ein eigenes Bild", () => {
    const art = fs.readFileSync(path.resolve(__dirname, "../../src/components/panel/write/addons/AddonArt.tsx"), "utf8");
    for (const code of ADDON_CODES) expect(art, code).toContain(`"${code}": `);
    // nur eigene Zeichnung: kein Bild von außen, kein Netz, keine Inline-Styles (strenge CSP)
    expect(art).not.toMatch(/https?:\/\/|<img\b|<image\b|\bhref=|\bstyle=/);
    expect(art).toMatch(/aria-hidden="true"/);
    const css = fs.readFileSync(path.resolve(__dirname, "../../src/components/panel/write/addons/AddonArt.module.css"), "utf8");
    // Farben nur über die Variablen des Panels
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
    expect(css).toMatch(/var\(--color-site-/);
  });
});

describe("Katalog: Texte in drei Sprachen", () => {
  it("jeder Eintrag hat in me, en und de Titel und Beschreibung – und es gibt keine Texte ohne Eintrag", () => {
    for (const lang of LANGS) {
      const catalog = files[lang].addons.catalog as unknown as Record<string, unknown>;
      const entries = Object.keys(catalog).filter((key) => typeof catalog[key] === "object");
      expect(entries.sort(), lang).toEqual([...ADDON_CODES].sort());
      for (const code of ADDON_CODES) {
        const title = texts[lang][`addons.catalog.${code}.title`] ?? "";
        const text = texts[lang][`addons.catalog.${code}.text`] ?? "";
        expect(title.trim().length, `${lang}:${code}`).toBeGreaterThan(1);
        expect(title.length, `${lang}:${code}`).toBeLessThanOrEqual(120); // so lang darf ein Titel für das Control Center sein
        expect(text.trim().length, `${lang}:${code}`).toBeGreaterThan(10);
        expect(addonTitle(code, lang)).toBe(title);
      }
      expect(texts[lang]["addons.hint.plus"], lang).toMatch(/PLUS/);
    }
  });

  it("keine Preise: nirgends eine Zahl mit € oder EUR, kein Prozent-Aufschlag, keine Fristen und keine Zusagen", () => {
    for (const lang of LANGS) {
      for (const [key, value] of Object.entries(texts[lang])) {
        expect(value, `${lang}:${key}`).not.toMatch(/\d\s*(€|EUR|eur\b|evr)/i);
        expect(value, `${lang}:${key}`).not.toMatch(/(€|EUR)\s*\d/);
        expect(value, `${lang}:${key}`).not.toMatch(/\d\s*%/);
        expect(value, `${lang}:${key}`).not.toMatch(/24\s?h|within \d+ (hours|days)|innerhalb von \d+ (Stunden|Tagen)|u roku od \d+/i);
        expect(value, `${lang}:${key}`).not.toMatch(/prv[aiou] (strana|stranica|mjesto) na Google|first page of Google|Platz 1|garant|guarantee/i);
      }
    }
  });

  it("me, en und de haben genau dieselben Schlüssel; kein Text ist leer; Platzhalter und Auszeichnungen stimmen überein", () => {
    const keys = Object.keys(texts.me).sort();
    expect(Object.keys(texts.en).sort()).toEqual(keys);
    expect(Object.keys(texts.de).sort()).toEqual(keys);
    expect(keys.length).toBeGreaterThan(80);
    for (const key of keys) {
      for (const lang of LANGS) expect(texts[lang][key]?.trim(), `${lang}:${key}`).not.toBe("");
      const expected = placeholders(texts.me[key] ?? "");
      expect(placeholders(texts.en[key] ?? ""), `en:${key}`).toEqual(expected);
      expect(placeholders(texts.de[key] ?? ""), `de:${key}`).toEqual(expected);
      expect(tags(texts.en[key] ?? ""), `en:${key}`).toEqual(tags(texts.me[key] ?? ""));
      expect(tags(texts.de[key] ?? ""), `de:${key}`).toEqual(tags(texts.me[key] ?? ""));
    }
  });

  it("eigener oberster Schlüssel „addons“ – ohne Überschneidung mit den anderen Dateien", () => {
    for (const file of [meAddons, enAddons, deAddons]) expect(Object.keys(file)).toEqual(["addons"]);
    for (const other of [meBase, enBase, deBase, meRead, enRead, deRead, meWrite, enWrite, deWrite]) expect(Object.keys(other)).not.toContain("addons");
  });

  it("Mehrzahl: me mit one/few/other, en und de mit one/other", () => {
    const plural = Object.keys(texts.me).filter((k) => texts.me[k]?.includes("plural,"));
    expect(plural.sort()).toEqual(["addons.catalog.count", "addons.list.count", "addons.offerWaiting"]);
    for (const key of plural) {
      expect(texts.me[key], key).toMatch(/one \{.+\} few \{.+\} other \{.+\}/);
      expect(texts.en[key], key).toMatch(/one \{.+\} other \{.+\}/);
      expect(texts.de[key], key).toMatch(/one \{.+\} other \{.+\}/);
    }
  });

  it("Anrede: me „ti“ (ijekavisch, Latinica, „sajt“), de „Sie“ – nach außen nur „ApexStack“ bzw. „mi“", () => {
    const meAll = Object.values(texts.me).join("\n");
    const deAll = Object.values(texts.de).join("\n");
    const enAll = Object.values(texts.en).join("\n");
    // keine Sie-Formen
    expect(meAll).not.toMatch(words("Izaberite|Napišite|Pošaljite|Opišite|Pogledajte|Sačekajte|Osvježite|Dodajte|Povucite|Prihvatite|Vaš[aeiu]?|Vam|Vas|Vi|mijenjate|koristite|dobijate|šaljete", "i"));
    for (const ti of ["Izaberi", "Opiši", "napiši", "šalješ", "mijenjaš", "koristiš", "Sačekaj", "Osvježi"]) expect(meAll, ti).toMatch(words(ti));
    // ijekavisch – und „sajt“, nicht „web-stranica“
    for (const ije of ["izmjene", "Izmjena", "zahtjev", "cijenom", "promijenimo", "mijenjaš", "Osvježi", "ovdje"]) expect(meAll, ije).toMatch(words(ije));
    expect(meAll).not.toMatch(words("izmene|izmena|zahtev\\p{L}*|cenom|cene|cenu|promenimo|menjaš|menja|Osveži|vreme|mesto|primer|uvek|lepo|nisu|ovde|posle|deo|delu", "i"));
    expect(meAll).not.toMatch(/web-?stranic/i);
    expect(meAll).toMatch(words("sajt|sajta|sajtu"));
    // Futur synthetisch
    expect(meAll).toMatch(/Poslaćemo/);
    expect(meAll).not.toMatch(/ćemo (ti )?(poslati|pripremiti|javiti)/);
    // Latinica mit č ć š ž đ, keine kyrillischen Zeichen
    expect(meAll).not.toMatch(/[Ѐ-ӿ]/);
    for (const letter of ["č", "ć", "š", "ž"]) expect(meAll).toContain(letter);
    // de: kein „du“
    expect(deAll).not.toMatch(words("du|dein|deine|deinen|deinem|deiner|dich|dir", "i"));
    expect(deAll).toMatch(words("Sie"));
    // kein Nachname
    for (const all of [meAll, deAll, enAll]) expect(all).not.toMatch(/Stevovi/i);
  });

  it("die Seite heißt „Dodaci i izmjene“, die Navigation „Dodaci“ / „Add-ons“ / „Zusätze“", () => {
    expect(meAddons.addons.title).toBe("Dodaci i izmjene");
    expect([meBase.nav.addons, enBase.nav.addons, deBase.nav.addons]).toEqual(["Dodaci", "Add-ons", "Zusätze"]);
    expect([meBase.navShort.addons, enBase.navShort.addons, deBase.navShort.addons]).toEqual(["Dodaci", "Add-ons", "Zusätze"]);
    expect(meAddons.addons.form.noteLabel).toBe("Opiši šta tačno želiš");
    expect(meAddons.addons.form.submit).toBe("Pošalji zahtjev");
    expect(meAddons.addons.list.title).toBe("Tvoji zahtjevi");
    expect(meAddons.addons.withdraw.button).toBe("Povuci zahtjev");
    expect(Object.values(meAddons.addons.list.step)).toEqual(["Poslato", "Ponuda", "Poklon", "Prihvaćeno", "Račun", "U radu", "Završeno"]);
    expect(meAddons.addons.list.invoicePdf).toBe("Račun (PDF)");
  });

  it("Rechnung erst nach der Bestätigung: Einleitung, Hinweis nach der Annahme und Karte der Anfrage sagen das – ohne Frist", () => {
    // Einleitung: nicht mehr „račun te čeka u profilu“
    expect(meAddons.addons.lead).toContain("kad je prihvatiš, račun ti stiže u profil");
    expect(meAddons.addons.lead).not.toMatch(/te čeka u profilu/);
    // Hinweis nach der Annahme ohne Rechnungsnummer
    expect(meWrite.billing.offer.done).toBe("Ponuda {number} je prihvaćena. Račun stiže u tvoj profil čim ga potvrdimo. Hvala!");
    expect(enWrite.billing.offer.done).toMatch(/\{number\}.*invoice.*as soon as we confirm it/);
    expect(deWrite.billing.offer.done).toMatch(/\{number\}.*Rechnung.*sobald wir sie bestätigt haben/);
    // mit Rechnungsnummer (das Control Center erstellt sie doch schon bei der Annahme): wie bisher, wo sie liegt
    expect(meWrite.billing.offer.doneInvoice).toMatch(/\{invoice\}.*Računi/);
    expect(enWrite.billing.offer.doneInvoice).toContain("{invoice}");
    expect(deWrite.billing.offer.doneInvoice).toContain("{invoice}");
    // Karte einer angenommenen Anfrage ohne Rechnung
    expect(meAddons.addons.list.state.accepted).toBe("Ponuda je prihvaćena. Račun stiže čim ga potvrdimo; naći ćeš ga pod <link>Ponude i računi</link>.");
    expect(enAddons.addons.list.state.accepted).toMatch(/as soon as we confirm it.*<link>/);
    expect(deAddons.addons.list.state.accepted).toMatch(/sobald wir sie bestätigt haben.*<link>/);
    expect(meAddons.addons.list.state.acceptedInvoice).toContain("{number}");
    // keine Aussage, wie lange die Bestätigung dauert
    for (const text of [
      meWrite.billing.offer.done, enWrite.billing.offer.done, deWrite.billing.offer.done,
      meAddons.addons.lead, enAddons.addons.lead, deAddons.addons.lead,
      meAddons.addons.list.state.accepted, enAddons.addons.list.state.accepted, deAddons.addons.list.state.accepted,
    ]) {
      // („as soon as“ und „sobald“ nennen die Bedingung, keine Frist)
      expect(text).not.toMatch(/\d|odmah|uskoro|danas|sutra|brzo|u roku|\bvery soon\b|\bsoon[.!]|\bshortly\b|\btoday\b|\btomorrow\b|\bwithin\b|right away|\bgleich\b|\bbald\b|\bheute\b|\bmorgen\b|\binnerhalb\b|\bumgehend\b|\bsofort\b/i);
    }
  });
});

describe("Navigation: Bereich „Dodaci“", () => {
  const none: NavFeatures = { apps: false, visitors: false, uptime: false, domains: false, invoices: false, reports: false, chat: false, files: false, offers: false, approvals: false };
  const all: NavFeatures = { apps: true, visitors: true, uptime: true, domains: true, invoices: true, reports: true, chat: true, files: true, offers: true, approvals: true, requests: true };

  it("nur sichtbar, wenn features.requests an ist – fehlt der Schalter (Live-Control-Center), bleibt alles wie bisher", () => {
    expect(sectionById("addons")).toMatchObject({ id: "addons", href: "/dodaci" });
    expect(sectionsFor({ ...none, requests: true }).map((s) => s.id)).toEqual(["overview", "addons", "settings"]);
    expect(sectionsFor(none).map((s) => s.id)).toEqual(["overview", "settings"]);
    expect(sectionsFor({ ...none, requests: false }).map((s) => s.id)).toEqual(["overview", "settings"]);
    expect(sectionsFor(null).map((s) => s.id)).toEqual(["overview", "settings"]);
    // ohne den Schalter: genau die bisherige Liste
    const { requests: _requests, ...old } = all;
    expect(sectionsFor(old).map((s) => s.id)).toEqual(["overview", "apps", "visitors", "uptime", "messages", "files", "billing", "approvals", "reports", "domains", "settings"]);
    expect(sectionsFor(all).map((s) => s.id)).toEqual(["overview", "apps", "visitors", "uptime", "messages", "files", "addons", "billing", "approvals", "reports", "domains", "settings"]);
    expect(NAV_SECTIONS.filter((s) => s.id === "addons")).toHaveLength(1);
  });

  it("untere Leiste am Handy: Rang direkt nach „Ponude i računi“", () => {
    // mit Apps: Überblick, Nachrichten, Apps, Finanzen – Dodaci unter „Više“
    const withApps = tabbarSplit(sectionsFor(all));
    expect(withApps.main.map((s) => s.id)).toEqual(["overview", "messages", "apps", "billing"]);
    expect(withApps.more.map((s) => s.id)).toContain("addons");
    // ohne Apps rückt Dodaci in die Leiste
    const noApps = tabbarSplit(sectionsFor({ ...all, apps: false }));
    expect(noApps.main.map((s) => s.id).sort()).toEqual(["addons", "billing", "messages", "overview"]);
    // wenige Bereiche: alle direkt
    const few = sectionsFor({ ...none, chat: true, invoices: true, requests: true });
    expect(tabbarSplit(few)).toEqual({ main: few, more: [] });
  });

  it("jede Sprache hat einen Namen und einen kurzen Namen für den Bereich", () => {
    for (const base of [meBase, enBase, deBase]) {
      expect(base.nav.addons.length).toBeGreaterThan(2);
      expect(base.navShort.addons.length).toBeLessThanOrEqual(10);
    }
  });
});
