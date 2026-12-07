import { intlLocale, type Lang } from "@/lib/langs";

/**
 * Name eines Landes aus dem zweistelligen Kürzel (Cloudflare liefert „ME“, „RS“ …). Läuft nur auf
 * dem Server – der Browser bekommt den fertigen Namen. Unbekannte oder verformte Kürzel (z. B. „XX“,
 * „T1“ für Tor) ergeben null; die Seite schreibt dann „Nepoznato“.
 */
export function countryName(code: string, lang: Lang): string | null {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean) || clean === "XX" || clean === "ZZ") return null;
  try {
    const name = new Intl.DisplayNames([intlLocale(lang)], { type: "region", fallback: "none" }).of(clean);
    return name && name !== clean ? name : null;
  } catch {
    return null;
  }
}
