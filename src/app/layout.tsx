import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { bricolage, instrument } from "./fonts";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    title: { default: t("title"), template: `%s · ${t("title")}` },
    description: t("description"),
    robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
    referrer: "same-origin",
    formatDetection: { telephone: false, email: false, address: false },
    // Startbildschirm-Symbol am iPhone: öffnet ohne Adressleiste (Manifest: ./manifest.ts, Symbol: ./apple-icon.png)
    appleWebApp: { capable: true, title: "ApexStack", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#faf8f4",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  // Texte für Bausteine im Browser. Die E-Mail-Texte braucht dort niemand.
  const { mail: _mail, ...messages } = await getMessages();
  void _mail;
  return (
    <html lang={locale} className={`${bricolage.variable} ${instrument.variable}`}>
      <body>
        <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
