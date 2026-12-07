import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * Feste Kopfzeilen für jede Antwort (auch statische Dateien). Die Content-Security-Policy
 * mit Nonce setzt src/middleware.ts je Anfrage – siehe src/lib/security-headers.ts.
 */
const STATIC_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // same-origin statt no-referrer: Bei no-referrer schicken Browser bei Formular-POSTs „Origin: null“,
  // dann schlüge die Herkunftsprüfung fehl. Nach außen geht trotzdem kein Referrer.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  // Eigener Ausgabeordner für die HTTP-Tests, damit sie einem laufenden Entwicklungsserver nicht in die Quere kommen.
  distDir: process.env.PORTAL_DIST_DIR || ".next",
  poweredByHeader: false,
  // Die Anzeige von Next unten links würde am Handy den ersten Reiter der unteren Leiste verdecken.
  devIndicators: false,
  reactStrictMode: true,
  serverExternalPackages: ["better-sqlite3", "@node-rs/argon2"],
  async headers() {
    return [
      { source: "/:path*", headers: STATIC_HEADERS },
      // Kein Einbetten – außer dem Inhalt einer Mail in „E-pošta“, und den nur auf eigenen Seiten
      { source: "/((?!okvir/).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      { source: "/okvir/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      {
        // API-Antworten sind nie Dokumente: nichts laden, nichts einbetten, nichts zwischenspeichern.
        source: "/api/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
