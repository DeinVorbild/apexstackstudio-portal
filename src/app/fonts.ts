import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";

// Dieselben Schriften wie die Website, selbst gehostet über next/font: Next lädt die Dateien beim
// Build und liefert sie von der eigenen Adresse aus – keine Anfrage an Google im Browser.
// Anders als auf der Website wird auch latin-ext vorgeladen: Das Panel ist zuerst montenegrinisch,
// und č ć š ž đ sollen nicht nachträglich umspringen.
export const bricolage = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  axes: ["opsz"], // große Überschriften in der Display-Zeichnung
  display: "swap",
  variable: "--font-bricolage",
});

export const instrument = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-instrument",
});
