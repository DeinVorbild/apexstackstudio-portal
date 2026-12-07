/** Text zum Angebot – reine Rechnung, ohne Oberfläche. */

/** ab hier gilt ein Text als lang: Die Karte zeigt dann zuerst nur den Anfang und einen Knopf „alles zeigen“ */
export const OFFER_TEXT_LONG_CHARS = 420;
export const OFFER_TEXT_LONG_LINES = 7;

/** Der Text, wie ihn das Panel zeigt: Zeilenenden vereinheitlicht, Leerraum außen weg; leer = kein Text (null). */
export function offerText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/g, "\n").trim();
  return text.length > 0 ? text : null;
}

export function isLongOfferText(text: string): boolean {
  return text.length > OFFER_TEXT_LONG_CHARS || text.split("\n").length > OFFER_TEXT_LONG_LINES;
}
