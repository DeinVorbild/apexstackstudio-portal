import { describe, expect, it } from "vitest";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import me from "@/messages/me.json";
import { NAV_SECTIONS } from "@/lib/nav";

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
  // {name} und {minutes, plural, …} – nur der Name zählt
  return [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1] ?? "").filter((n) => n !== "one" && n !== "few" && n !== "other").sort();
}

describe("Texte in drei Sprachen", () => {
  it("me, en und de haben genau dieselben Schlüssel", () => {
    const keys = Object.keys(texts.me).sort();
    expect(Object.keys(texts.en).sort()).toEqual(keys);
    expect(Object.keys(texts.de).sort()).toEqual(keys);
    expect(keys.length).toBeGreaterThan(100);
  });

  it("kein Text ist leer", () => {
    for (const [lang, entries] of Object.entries(texts)) {
      for (const [key, value] of Object.entries(entries)) expect(value.trim(), `${lang}:${key}`).not.toBe("");
    }
  });

  it("dieselben Platzhalter in allen drei Sprachen", () => {
    for (const key of Object.keys(texts.me)) {
      const expected = [...new Set(placeholders(texts.me[key] ?? ""))];
      expect([...new Set(placeholders(texts.en[key] ?? ""))], `en:${key}`).toEqual(expected);
      expect([...new Set(placeholders(texts.de[key] ?? ""))], `de:${key}`).toEqual(expected);
    }
  });

  it("jeder Bereich der Navigation hat einen Namen", () => {
    for (const section of NAV_SECTIONS) {
      for (const lang of ["me", "en", "de"] as const) expect(texts[lang][`nav.${section.id}`]).toBeTruthy();
    }
  });

  it("Anrede: me „ti“, de „Sie“ – und unterschrieben wird nur mit „Leo“", () => {
    const meAll = Object.values(texts.me).join("\n");
    const deAll = Object.values(texts.de).join("\n");
    // me: keine Sie-Formen wie „Prijavite se“, „Unesite“, „Vaš“
    expect(meAll).not.toMatch(/\b(Prijavite|Unesite|Pokušajte|Izaberite|Sačekajte|Vaš[aeiu]?|Vam)\b/);
    // de: kein „du“
    expect(deAll).not.toMatch(/\b(du|dein|deine|deinen|dich|dir)\b/i);
    for (const lang of ["me", "en", "de"] as const) expect(texts[lang]["mail.reset.signature"]).toBe("Leo");
    // me ist ijekavisch
    expect(meAll).toMatch(/\b(Sljedeći|Izvještaji|mjestu|Provjeri)\b/);
    expect(meAll).not.toMatch(/\b(Sledeći|Izveštaji|mestu|Proveri)\b/);
  });
});
