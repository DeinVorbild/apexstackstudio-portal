import { describe, expect, it } from "vitest";
import base from "@/messages/me.json";
import de from "@/messages/de.read.json";
import en from "@/messages/en.read.json";
import me from "@/messages/me.read.json";
import write from "@/messages/me.write.json";
import { KNOWN_METRICS } from "@/components/panel/read/logic";

/** Texte der lesenden Bereiche (`*.read.json`): gleiche Schlüssel und Platzhalter in me, en und de. */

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

/**
 * Namen der Platzhalter eines ICU-Textes. Gezählt wird nur, was wirklich ein Platzhalter ist:
 * `{name}` und `{count, plural, …}` – nicht der Text in den Zweigen einer Mehrzahl (`one {dan}`).
 * Platzhalter stehen auf ungerader Klammertiefe, Zweige auf gerader.
 */
function placeholders(text: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") {
      depth += 1;
      if (depth % 2 === 1) {
        const match = /^\s*(\w+)\s*[,}]/.exec(text.slice(i + 1));
        if (match?.[1]) names.add(match[1]);
      }
    } else if (ch === "}") {
      depth -= 1;
    }
  }
  return [...names].sort();
}

/** Tags für hervorgehobenen Text (`<b>…</b>`) */
function tags(text: string): string[] {
  return [...new Set([...text.matchAll(/<(\w+)>/g)].map((m) => m[1] ?? ""))].sort();
}

describe("Texte der lesenden Bereiche in drei Sprachen", () => {
  it("me, en und de haben genau dieselben Schlüssel", () => {
    const keys = Object.keys(texts.me).sort();
    expect(Object.keys(texts.en).sort()).toEqual(keys);
    expect(Object.keys(texts.de).sort()).toEqual(keys);
    expect(keys.length).toBeGreaterThan(300);
  });

  it("eigene oberste Schlüssel – keine Überschneidung mit dem Rahmen oder den Bereichen zum Mitmachen", () => {
    const own = Object.keys(me).sort();
    expect(own).toEqual(["charts", "domains", "overview", "projectDetail", "readCommon", "reports", "sorted", "uptime", "visitors"]);
    for (const key of own) {
      expect(Object.keys(base), `Rahmen hat „${key}“`).not.toContain(key);
      expect(Object.keys(write), `write hat „${key}“`).not.toContain(key);
    }
  });

  it("kein Text ist leer, keiner beginnt oder endet mit Leerzeichen", () => {
    for (const [lang, entries] of Object.entries(texts)) {
      for (const [key, value] of Object.entries(entries)) {
        expect(value.trim(), `${lang}:${key}`).not.toBe("");
        expect(value, `${lang}:${key}`).toBe(value.trim());
      }
    }
  });

  it("dieselben Platzhalter und Hervorhebungen in allen drei Sprachen; Klammern gehen auf", () => {
    for (const key of Object.keys(texts.me)) {
      const expected = placeholders(texts.me[key] ?? "");
      expect(placeholders(texts.en[key] ?? ""), `en:${key}`).toEqual(expected);
      expect(placeholders(texts.de[key] ?? ""), `de:${key}`).toEqual(expected);
      expect(tags(texts.en[key] ?? ""), `en:${key}`).toEqual(tags(texts.me[key] ?? ""));
      expect(tags(texts.de[key] ?? ""), `de:${key}`).toEqual(tags(texts.me[key] ?? ""));
      for (const lang of ["me", "en", "de"] as const) {
        const text = texts[lang][key] ?? "";
        expect((text.match(/\{/g) ?? []).length, `${lang}:${key}`).toBe((text.match(/\}/g) ?? []).length);
      }
    }
  });

  it("Mehrzahl: me mit one/few/other, en und de mit one/other", () => {
    for (const key of Object.keys(texts.me)) {
      const text = texts.me[key] ?? "";
      if (!/,\s*plural\s*,/.test(text)) continue;
      expect(text, `me:${key}`).toMatch(/\bone\s*\{/);
      expect(text, `me:${key}`).toMatch(/\bfew\s*\{/);
      expect(text, `me:${key}`).toMatch(/\bother\s*\{/);
      for (const lang of ["en", "de"] as const) {
        const other = texts[lang][key] ?? "";
        expect(other, `${lang}:${key}`).toMatch(/,\s*plural\s*,/);
        expect(other, `${lang}:${key}`).toMatch(/\bone\s*\{/);
        expect(other, `${lang}:${key}`).toMatch(/\bother\s*\{/);
        expect(other, `${lang}:${key}`).not.toMatch(/\bfew\s*\{/);
      }
    }
  });

  it("Anrede: me „ti“, de „Sie“, en „you“", () => {
    const meAll = Object.values(texts.me).join("\n");
    const deAll = Object.values(texts.de).join("\n");
    const enAll = Object.values(texts.en).join("\n");
    // me: keine Sie-Formen
    expect(meAll).not.toMatch(/\b(Pogledajte|Pokušajte|Izaberite|Preuzmite|Otvorite|Javite|Možete|Vidite|Vaš[aeiu]?|Vaših|Vam|Vama)\b/);
    expect(meAll).toMatch(/\b(tvoj|tvoje|tvoji|tvojih|tvog)\b/i);
    // de: kein „du“
    expect(deAll).not.toMatch(/\b(du|dein|deine|deinen|deiner|dich|dir)\b/i);
    expect(deAll).toMatch(/\b(Sie|Ihre|Ihrer|Ihren)\b/);
    expect(enAll).toMatch(/\byou(r)?\b/i);
  });

  it("me ist ijekavisch und in Latinica", () => {
    const meAll = Object.values(texts.me).join("\n");
    expect(meAll).toMatch(/\b(posljednjih|Izvještaj|izvještaj|mjesec|Vrijeme|vrijeme|prije|ovdje|Mjereno|mjereno)\b/);
    expect(meAll).not.toMatch(/\b(poslednjih|izveštaj|mesec|vreme|pre|ovde|mereno|sledeć\w*|nisu|deo|uvek|primer\w*|promen\w*|obaveštenj\w*|dostupnošću)\b/i);
    // „nijesu“ statt „nisu“ wie im Rahmen
    expect(meAll).toMatch(/\bnijesu\b/);
    // keine kyrillischen Buchstaben
    expect(meAll).not.toMatch(/[Ѐ-ӿ]/);
  });

  it("nach außen spricht „mi“ – kein Nachname, keine Technik-Wörter für den Kunden", () => {
    for (const [lang, entries] of Object.entries(texts)) {
      const all = Object.values(entries).join("\n");
      expect(all, lang).not.toMatch(/Control Center|Cloudflare|Supabase|Mock|API|Endpoint|JSON|Token/);
      expect(all, lang).not.toMatch(/Stevovi/i);
    }
  });

  it("jeder bekannte Schlüssel der Geschäftszahlen hat in allen Sprachen einen Namen", () => {
    for (const key of KNOWN_METRICS) {
      for (const lang of ["me", "en", "de"] as const) expect(texts[lang][`projectDetail.activity.metric.${key}`], `${lang}:${key}`).toBeTruthy();
    }
    expect(texts.me["projectDetail.activity.metric.rides"]).toBe("Vožnje");
    expect(texts.de["projectDetail.activity.metric.fault_reports"]).toBe("Störungsmeldungen");
    expect(texts.en["projectDetail.activity.metric.orders"]).toBe("Orders");
  });

  it("die Hinweise der Schnittstelle stehen in allen Sprachen da", () => {
    // „bez posjetilaca iz EU“
    expect(texts.me["readCommon.euExcluded"]).toMatch(/Bez posjetilaca iz EU/);
    expect(texts.en["readCommon.euExcluded"]).toMatch(/Without visitors from the EU/);
    expect(texts.de["readCommon.euExcluded"]).toMatch(/Ohne Besucher aus der EU/);
    // „najmanje“: nur Geräte mit erlaubten Mitteilungen zählen
    expect(texts.me["projectDetail.apps.devices.atLeast"]).toBe("najmanje");
    expect(texts.me["projectDetail.apps.devices.hint"]).toMatch(/obavještenja/);
    expect(texts.de["projectDetail.apps.devices.atLeast"]).toBe("mindestens");
    expect(texts.en["projectDetail.apps.devices.atLeast"]).toBe("at least");
    // Besuche gegen Seitenaufrufe
    for (const lang of ["me", "en", "de"] as const) {
      expect(texts[lang]["visitors.explain.visits"]).toContain("<b>");
      expect(texts[lang]["visitors.explain.pageViews"]).toContain("<b>");
      expect(texts[lang]["visitors.explain.privacy"]).toMatch(/UTC/);
    }
    // neutrale Meldung bei einer Störung: „später erneut“, ohne Technik
    expect(texts.me["readCommon.unavailable.text"]).toMatch(/Pokušaj ponovo/);
    expect(texts.de["readCommon.unavailable.text"]).toMatch(/erneut/);
    expect(texts.en["readCommon.unavailable.text"]).toMatch(/try again/i);
  });
});
