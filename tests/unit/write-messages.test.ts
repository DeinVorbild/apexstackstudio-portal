import { describe, expect, it } from "vitest";
import deBase from "@/messages/de.json";
import deRead from "@/messages/de.read.json";
import de from "@/messages/de.write.json";
import enBase from "@/messages/en.json";
import enRead from "@/messages/en.read.json";
import en from "@/messages/en.write.json";
import meBase from "@/messages/me.json";
import meRead from "@/messages/me.read.json";
import me from "@/messages/me.write.json";

/** Texte der Bereiche zum Mitmachen: gleiche Schlüssel in drei Sprachen, richtige Anrede, eigene oberste Schlüssel. */

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

const texts = { me: flatten(me), en: flatten(en), de: flatten(de) };

function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1] ?? "").filter((n) => !["one", "few", "other"].includes(n)))].sort();
}

function tags(text: string): string[] {
  return [...new Set([...text.matchAll(/<(\w+)>/g)].map((m) => m[1] ?? ""))].sort();
}

describe("Texte der Bereiche zum Mitmachen", () => {
  it("me, en und de haben genau dieselben Schlüssel", () => {
    const keys = Object.keys(texts.me).sort();
    expect(Object.keys(texts.en).sort()).toEqual(keys);
    expect(Object.keys(texts.de).sort()).toEqual(keys);
    expect(keys.length).toBeGreaterThan(200);
  });

  it("die obersten Schlüssel: Chat, Dateien, Geld, Freigaben, Einstellungen – ohne Überschneidung mit den anderen Dateien", () => {
    const own = Object.keys(me).sort();
    expect(own).toEqual(["approvals", "billing", "chat", "files", "settings", "writeCommon"]);
    expect(Object.keys(en).sort()).toEqual(own);
    expect(Object.keys(de).sort()).toEqual(own);
    for (const other of [meBase, enBase, deBase, meRead, enRead, deRead]) {
      for (const key of own) expect(Object.keys(other)).not.toContain(key);
    }
  });

  it("kein Text ist leer; Platzhalter und Auszeichnungen stimmen in allen Sprachen überein", () => {
    for (const key of Object.keys(texts.me)) {
      for (const lang of ["me", "en", "de"] as const) expect(texts[lang][key]?.trim(), `${lang}:${key}`).not.toBe("");
      const expected = placeholders(texts.me[key] ?? "");
      expect(placeholders(texts.en[key] ?? ""), `en:${key}`).toEqual(expected);
      expect(placeholders(texts.de[key] ?? ""), `de:${key}`).toEqual(expected);
      expect(tags(texts.en[key] ?? ""), `en:${key}`).toEqual(tags(texts.me[key] ?? ""));
      expect(tags(texts.de[key] ?? ""), `de:${key}`).toEqual(tags(texts.me[key] ?? ""));
    }
  });

  it("Mehrzahl: me mit one/few/other, en und de mit one/other", () => {
    const plural = Object.keys(texts.me).filter((k) => texts.me[k]?.includes("plural,"));
    expect(plural.length).toBeGreaterThanOrEqual(5);
    for (const key of plural) {
      expect(texts.me[key], key).toMatch(/one \{.+\} few \{.+\} other \{.+\}/);
      expect(texts.en[key], key).toMatch(/one \{.+\} other \{.+\}/);
      expect(texts.de[key], key).toMatch(/one \{.+\} other \{.+\}/);
    }
  });

  it("Anrede: me „ti“ (ijekavisch, Latinica), de „Sie“ – nach außen nur „Leo“ bzw. „mi“", () => {
    const meAll = Object.values(texts.me).join("\n");
    const deAll = Object.values(texts.de).join("\n");
    const enAll = Object.values(texts.en).join("\n");
    expect(meAll).not.toMatch(/\b(Prijavite|Unesite|Pokušajte|Izaberite|Sačekajte|Provjerite|Napišite|Pošaljite|Pogledajte|Osvježite|Vaš[aeiu]?|Vam|Vas)\b/);
    expect(deAll).not.toMatch(/\b(du|dein|deine|deinen|deinem|dich|dir)\b/i);
    // ijekavisch
    expect(meAll).toMatch(/\b(Provjeri|Ovdje|obavještenja|izmjene|nijesu|promijenimo|Poslije)\b/);
    expect(meAll).not.toMatch(/\b(Proveri|Ovde|obaveštenja|izmene|nisu|promenimo|Posle|uspelo|mesec|vreme)\b/i);
    // keine kyrillischen Zeichen
    expect(meAll).not.toMatch(/[\u0400-\u04FF]/);
    // kein Nachname, keine erfundenen Zusagen zu Antwortzeiten
    for (const all of [meAll, deAll, enAll]) {
      expect(all).not.toMatch(/Stevovi/i);
      expect(all).not.toMatch(/24\s?h|within \d+ hours|innerhalb von \d+ Stunden|u roku od \d+ sata/i);
    }
  });

  it("Monate: zwölf kurze Namen je Sprache", () => {
    for (const lang of ["me", "en", "de"] as const) {
      const months = Array.from({ length: 12 }, (_, i) => texts[lang][`writeCommon.months.m${i + 1}`]);
      expect(months.every((m) => typeof m === "string" && m.length >= 3 && m.length <= 5), lang).toBe(true);
      expect(new Set(months).size).toBe(12);
    }
    expect(texts.me["writeCommon.months.m11"]).toBe("nov");
    expect(texts.me["writeCommon.months.m8"]).toBe("avg");
  });

  it("Dateitypen und Grenze stehen im Hinweis so, wie die Schnittstelle sie nennt", () => {
    for (const lang of ["me", "en", "de"] as const) {
      const hint = texts[lang]["files.upload.hint"] ?? "";
      for (const type of ["JPG", "PNG", "WebP", "HEIC", "SVG", "PDF", "DOCX", "XLSX", "TXT", "ZIP"]) expect(hint, `${lang}:${type}`).toContain(type);
      expect(hint).toContain("25 MB");
    }
  });
});
