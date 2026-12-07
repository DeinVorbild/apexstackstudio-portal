import type { MetadataRoute } from "next";

/**
 * Web-App-Manifest: Damit lässt sich das Panel auf den Startbildschirm des Handys legen und öffnet
 * dann ohne Adressleiste wie eine App (Wunsch Leo, 24.11.2026: Kunden sollen über das Panel
 * schreiben statt über WhatsApp). Name und Farben fest, ohne Kundendaten – die Datei ist ohne
 * Anmeldung abrufbar. Symbole: public/app-icon-*.png (vollflächig, Zeichen in der sicheren Mitte).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ApexStack – Zona za klijente",
    short_name: "ApexStack",
    description: "Zona za klijente ApexStackStudio: tvoji projekti na jednom mjestu.",
    lang: "sr-Latn-ME",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf8f4",
    theme_color: "#faf8f4",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
