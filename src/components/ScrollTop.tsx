"use client";

import { useEffect } from "react";

const KEY = "apex-portal:oben-anfangen";

/**
 * Nach dem Anmelden oder Registrieren soll die Startseite oben beginnen. Next behält beim Wechsel
 * von der (am Handy langen, heruntergescrollten) Formularseite sonst die Scroll-Position bei.
 * Das Formular merkt den Wunsch beim Absenden vor; der Rahmen des Panels löst ihn beim Erscheinen
 * ein. Zurück-Taste und Neuladen bleiben unberührt.
 */
export function rememberScrollTop(): void {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    /* Speicher gesperrt (privater Modus) – dann eben ohne */
  }
}

export function ScrollTopAfterSignIn() {
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(KEY)) {
        window.sessionStorage.removeItem(KEY);
        window.scrollTo(0, 0);
      }
    } catch {
      /* siehe oben */
    }
  }, []);
  return null;
}
