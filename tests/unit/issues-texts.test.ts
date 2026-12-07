import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ISSUE_COMMENT_MAX,
  ISSUE_COMMENT_MIN,
  ISSUE_FILES_MAX,
  ISSUE_SEVERITIES,
  ISSUE_TEXT_MAX,
  ISSUE_TEXT_MIN,
  ISSUE_TITLE_MAX,
  ISSUE_TITLE_MIN,
  ISSUE_WHERE_MAX,
  isIssueId,
  isIssueSeverity,
  normalizeLine,
} from "@/components/panel/write/rules";
import { NAV_SECTIONS, sectionById, sectionsFor, tabbarSplit, type NavFeatures } from "@/lib/nav";
import deAddons from "@/messages/de.addons.json";
import deIssues from "@/messages/de.issues.json";
import deBase from "@/messages/de.json";
import deRead from "@/messages/de.read.json";
import deWrite from "@/messages/de.write.json";
import enAddons from "@/messages/en.addons.json";
import enIssues from "@/messages/en.issues.json";
import enBase from "@/messages/en.json";
import enRead from "@/messages/en.read.json";
import enWrite from "@/messages/en.write.json";
import meAddons from "@/messages/me.addons.json";
import meIssues from "@/messages/me.issues.json";
import meBase from "@/messages/me.json";
import meRead from "@/messages/me.read.json";
import meWrite from "@/messages/me.write.json";

/**
 * „Prijava greške“: Regeln der Eingabe, Texte in drei Sprachen (gleiche Schlüssel, richtige Anrede,
 * kein Wort über Kosten) und die Navigation.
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
const texts = { me: flatten(meIssues), en: flatten(enIssues), de: flatten(deIssues) };

function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1] ?? "").filter((n) => !["one", "few", "other"].includes(n)))].sort();
}

/** Ganze Wörter – auch mit č, ć, š, ž, đ (das \b von JavaScript kennt nur ASCII-Buchstaben). */
function words(alternatives: string, flags = ""): RegExp {
  return new RegExp(`(?<!\\p{L})(${alternatives})(?!\\p{L})`, `u${flags}`);
}

describe("Regeln der Eingabe", () => {
  it("Grenzen wie in der Vorgabe", () => {
    expect([ISSUE_TITLE_MIN, ISSUE_TITLE_MAX, ISSUE_TEXT_MIN, ISSUE_TEXT_MAX, ISSUE_WHERE_MAX, ISSUE_FILES_MAX, ISSUE_COMMENT_MIN, ISSUE_COMMENT_MAX]).toEqual([3, 120, 10, 4000, 300, 10, 5, 1000]);
    expect([...ISSUE_SEVERITIES]).toEqual(["blocking", "annoying", "minor"]);
    for (const ok of ISSUE_SEVERITIES) expect(isIssueSeverity(ok)).toBe(true);
    for (const bad of ["critical", "BLOCKING", "", 1, null, undefined, ["minor"]]) expect(isIssueSeverity(bad)).toBe(false);
    for (const ok of ["G-1004", "9f0c1d2e-0000-4000-8000-000000000002", "a", "x".repeat(64)]) expect(isIssueId(ok)).toBe(true);
    for (const bad of ["", "x".repeat(65), "a/b", "..", "G 1", "G-1?x", 7, null]) expect(isIssueId(bad)).toBe(false);
    expect(normalizeLine("  Dugme \n  ne\tradi  ")).toBe("Dugme ne radi");
  });
});

describe("Texte in drei Sprachen", () => {
  it("me, en und de haben genau dieselben Schlüssel; kein Text ist leer; Platzhalter stimmen überein", () => {
    const keys = Object.keys(texts.me).sort();
    expect(Object.keys(texts.en).sort()).toEqual(keys);
    expect(Object.keys(texts.de).sort()).toEqual(keys);
    expect(keys.length).toBeGreaterThan(60);
    for (const key of keys) {
      for (const lang of LANGS) expect(texts[lang][key]?.trim(), `${lang}:${key}`).not.toBe("");
      const expected = placeholders(texts.me[key] ?? "");
      expect(placeholders(texts.en[key] ?? ""), `en:${key}`).toEqual(expected);
      expect(placeholders(texts.de[key] ?? ""), `de:${key}`).toEqual(expected);
    }
  });

  it("eigener oberster Schlüssel „issues“ – ohne Überschneidung mit den anderen Dateien", () => {
    for (const file of [meIssues, enIssues, deIssues]) expect(Object.keys(file)).toEqual(["issues"]);
    for (const other of [meBase, enBase, deBase, meRead, enRead, deRead, meWrite, enWrite, deWrite, meAddons, enAddons, deAddons]) {
      expect(Object.keys(other)).not.toContain("issues");
    }
  });

  it("die vereinbarten Wörter: Bereich, Knöpfe, Stände, Dringlichkeit", () => {
    expect([meBase.nav.issues, enBase.nav.issues, deBase.nav.issues]).toEqual(["Prijava greške", "Report a problem", "Fehler melden"]);
    expect(meIssues.issues.title).toBe("Prijava greške");
    expect(meIssues.issues.form.descriptionHint).toBe("Šta se dešava, a šta si očekivao?");
    expect(meIssues.issues.form.whereLabel).toBe("Gdje se dešava?");
    expect(meIssues.issues.form.submit).toBe("Pošalji prijavu");
    expect(meIssues.issues.list.title).toBe("Tvoje prijave");
    expect(Object.values(meIssues.issues.list.step)).toEqual(["Prijavljeno", "U radu", "Riješeno"]);
    expect(meIssues.issues.list.status.rejected).toBe("Nije greška");
    expect(meIssues.issues.reopen.button).toBe("Još ne radi");
    expect(Object.values(meIssues.issues.list.severity)).toEqual(["Blokira rad", "Smeta", "Sitnica"]);
    // jede Dringlichkeit und jeder Stand hat in jeder Sprache einen Namen
    for (const lang of LANGS) {
      for (const level of ISSUE_SEVERITIES) {
        expect(texts[lang][`issues.form.severity.${level}.title`], `${lang}:${level}`).toBeTruthy();
        expect(texts[lang][`issues.form.severity.${level}.text`], `${lang}:${level}`).toBeTruthy();
        expect(texts[lang][`issues.list.severity.${level}`]).toBe(texts[lang][`issues.form.severity.${level}.title`]);
      }
      for (const status of ["reported", "in_progress", "resolved", "rejected"]) {
        expect(texts[lang][`issues.list.status.${status}`], `${lang}:${status}`).toBeTruthy();
        expect(texts[lang][`issues.list.state.${status}`], `${lang}:${status}`).toBeTruthy();
      }
    }
  });

  it("kein Wort über Kosten, Angebote oder Rechnungen – und keine Zusagen zu Fristen", () => {
    for (const lang of LANGS) {
      for (const [key, value] of Object.entries(texts[lang])) {
        expect(value, `${lang}:${key}`).not.toMatch(/€|EUR|besplatn|naplat|cijen|plaća|ponud|račun|free of charge|for free|price|cost|charge|invoice|offer|kostenlos|kostet|Preis|Rechnung|Angebot|gratis/i);
        expect(value, `${lang}:${key}`).not.toMatch(/24\s?h|within \d+ (hours|days)|innerhalb von \d+ (Stunden|Tagen)|u roku od \d+|odmah ćemo|sofort beheben|right away/i);
      }
    }
  });

  it("Mehrzahl: me mit one/few/other, en und de mit one/other", () => {
    const plural = Object.keys(texts.me).filter((k) => texts.me[k]?.includes("plural,"));
    expect(plural).toEqual(["issues.list.count"]);
    expect(texts.me["issues.list.count"]).toMatch(/one \{.+\} few \{.+\} other \{.+\}/);
    expect(texts.en["issues.list.count"]).toMatch(/one \{.+\} other \{.+\}/);
    expect(texts.de["issues.list.count"]).toMatch(/one \{.+\} other \{.+\}/);
  });

  it("Anrede: me „ti“ (ijekavisch, Latinica, „sajt“), de „Sie“ – nach außen nur „ApexStack“ bzw. „mi“", () => {
    const meAll = Object.values(texts.me).join("\n");
    const deAll = Object.values(texts.de).join("\n");
    const enAll = Object.values(texts.en).join("\n");
    expect(meAll).not.toMatch(words("Opišite|Napišite|Pošaljite|Izaberite|Sačekajte|Osvježite|Uklonite|Dodajte|javite|pratite|vidite|Vaš[aeiu]?|Vam|Vas|Vi", "i"));
    for (const ti of ["Opiši", "Napiši", "Izaberi", "Sačekaj", "Osvježi", "Ukloni", "pratiš", "vidiš", "javi"]) expect(meAll, ti).toMatch(words(ti));
    // ijekavisch
    for (const ije of ["Ovdje", "Gdje", "Riješeno", "riješeno", "nijesmo", "izmjena", "promijenjena", "Osvježi", "dešava"]) expect(meAll, ije).toMatch(words(ije));
    expect(meAll).not.toMatch(words("Ovde|Gde|Rešeno|nismo|nisu|izmena|promenjena|Osveži|vreme|mesto|uvek|posle|greska|greske", "i"));
    expect(meAll).not.toMatch(/web-?stranic/i);
    expect(meAll).toMatch(words("sajt"));
    expect(meAll).not.toMatch(/[Ѐ-ӿ]/);
    for (const letter of ["č", "ć", "š", "ž"]) expect(meAll).toContain(letter);
    expect(deAll).not.toMatch(words("du|dein|deine|deinen|deinem|deiner|dich|dir", "i"));
    expect(deAll).toMatch(words("Sie"));
    for (const all of [meAll, deAll, enAll]) expect(all).not.toMatch(/Stevovi/i);
  });

  it("die Seite und das Formular reden nicht von Angebot, Rechnung oder Kosten", () => {
    const root = path.resolve(__dirname, "../../src");
    for (const file of ["app/(panel)/greske/page.tsx", "components/panel/write/issues/IssueForm.tsx", "components/panel/write/issues/ReopenIssue.tsx"]) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      expect(source, file).not.toMatch(/getOffers|getInvoices|AcceptOffer|totalCents|\/api\/offers|\/api\/invoices|ponude-i-racuni/);
    }
  });
});

describe("Navigation: Bereich „Prijava greške“", () => {
  const none: NavFeatures = { apps: false, visitors: false, uptime: false, domains: false, invoices: false, reports: false, chat: false, files: false, offers: false, approvals: false };
  const all: NavFeatures = { apps: true, visitors: true, uptime: true, domains: true, invoices: true, reports: true, chat: true, files: true, offers: true, approvals: true, requests: true, issues: true };

  it("nur sichtbar, wenn features.issues an ist – fehlt der Schalter (Live-Control-Center), bleibt alles wie bisher", () => {
    expect(sectionById("issues")).toMatchObject({ id: "issues", href: "/greske" });
    expect(sectionsFor({ ...none, issues: true }).map((s) => s.id)).toEqual(["overview", "issues", "settings"]);
    expect(sectionsFor({ ...none, issues: false }).map((s) => s.id)).toEqual(["overview", "settings"]);
    expect(sectionsFor(none).map((s) => s.id)).toEqual(["overview", "settings"]);
    const { requests: _requests, issues: _issues, ...old } = all;
    expect(sectionsFor(old).map((s) => s.id)).toEqual(["overview", "apps", "visitors", "uptime", "messages", "files", "billing", "approvals", "reports", "domains", "settings"]);
    expect(sectionsFor(all).map((s) => s.id)).toEqual(["overview", "apps", "visitors", "uptime", "messages", "files", "addons", "issues", "billing", "approvals", "reports", "domains", "settings"]);
    expect(NAV_SECTIONS.filter((s) => s.id === "issues")).toHaveLength(1);
  });

  it("untere Leiste am Handy: Rang direkt nach „Dodaci“", () => {
    const withApps = tabbarSplit(sectionsFor(all));
    expect(withApps.main.map((s) => s.id)).toEqual(["overview", "messages", "apps", "billing"]);
    expect(withApps.more.map((s) => s.id)).toEqual(expect.arrayContaining(["addons", "issues"]));
    // ohne Apps und ohne Finanzen: Überblick, Nachrichten, Dodaci, Prijava greške
    const slim = tabbarSplit(sectionsFor({ ...all, apps: false, invoices: false, offers: false }));
    expect(slim.main.map((s) => s.id).sort()).toEqual(["addons", "issues", "messages", "overview"]);
    // ohne Dodaci rückt Prijava greške vor die Freigaben
    const noAddons = tabbarSplit(sectionsFor({ ...all, apps: false, requests: false }));
    expect(noAddons.main.map((s) => s.id).sort()).toEqual(["billing", "issues", "messages", "overview"]);
  });

  it("jede Sprache hat einen Namen und einen kurzen Namen für den Bereich", () => {
    expect([meBase.navShort.issues, enBase.navShort.issues, deBase.navShort.issues]).toEqual(["Greške", "Problems", "Fehler"]);
    for (const base of [meBase, enBase, deBase]) expect(base.navShort.issues.length).toBeLessThanOrEqual(10);
  });
});
