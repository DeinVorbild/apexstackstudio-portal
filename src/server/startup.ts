import "server-only";
import { loadKeySecret } from "./crypto";
import { ccServiceKey, ccUrl, keySecretRaw, mail, mockEnabled, portalOrigin, trustProxy } from "./env";
import { logError, logInfo, registerSecret } from "./log";

/**
 * Prüfung der Einstellungen beim Start. Meldet verständlich, was fehlt – nennt aber nie einen Wert.
 * Der Server startet trotzdem; betroffene Funktionen zeigen dann die neutrale Störungsmeldung.
 */
export function checkConfig(): void {
  // Geheimnisse für die Schwärzung im Protokoll anmelden
  registerSecret(ccServiceKey());
  registerSecret(keySecretRaw());

  try {
    loadKeySecret();
  } catch (err) {
    logError("einstellungen", err instanceof Error && err.name === "KeySecretError" ? err.message : "APEX_CC_KEY_SECRET nicht lesbar");
  }

  if (mockEnabled()) {
    logInfo("einstellungen", "APEX_CC_MOCK=1 – das Panel arbeitet mit Beispieldaten, ohne Verbindung zum Control Center");
    if (process.env.NODE_ENV === "production" && portalOrigin()?.startsWith("https://")) {
      logError("einstellungen", "Beispieldaten sind auf einer öffentlichen Adresse aktiv (APEX_CC_MOCK=1)");
    }
  } else {
    if (!ccUrl()) logError("einstellungen", "APEX_CC_URL fehlt oder ist keine gültige Adresse");
    if (!ccServiceKey()) {
      logError("einstellungen", "APEX_CC_SERVICE_KEY fehlt – Einladungen und Passwort-Mails gehen nicht");
    }
    if (mail().driver === "file") {
      logError("einstellungen", "MAIL_DRIVER=file: Passwort-Mails werden nur in den Postausgang geschrieben, nicht verschickt");
    }
  }

  if (process.env.NODE_ENV === "production" && !trustProxy()) {
    logInfo(
      "einstellungen",
      "PORTAL_TRUST_PROXY ist aus – die Adresse der Besucher ist unbekannt, die Bremsen je IP-Adresse greifen nicht (Sperre je E-Mail gilt weiter)",
    );
  }

  if (process.env.NODE_ENV === "production" && !portalOrigin()) {
    logError("einstellungen", "PORTAL_ORIGIN fehlt – Links in E-Mails und die Herkunftsprüfung brauchen die öffentliche Adresse");
  }
}
