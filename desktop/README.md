# Desktop-Programm „ApexStackStudio“ (Windows, macOS)

Ein kleines Programm (Tauri 2), das die Zona za klijente – `https://portal.apexstackstudio.com` – in einem eigenen
Fenster mit dem ApexStackStudio-Symbol öffnet. Kunden melden sich darin wie im Browser an. Inhalt und Funktionen
kommen immer vom Server: Ein Update des Panels braucht kein neues Programm.

- Die Seite bekommt keine Rechte an der App (keine Befehle, kein Dateizugriff).
- Links aus E-Mails und fremde Seiten öffnet der Standard-Browser, `mailto:` das Mailprogramm.
- Rechnungen und Anhänge landen im Ordner „Downloads“; das Programm zeigt die Datei danach im Ordner.

## Bauen

Am einfachsten über GitHub: **Actions → „Desktop-Programm“ → „Run workflow“**. Nach ca. 10–15 Minuten liegen unter dem
Lauf zwei Artefakte: `apexstackstudio-windows` (Installer `.exe`) und `apexstackstudio-macos` (`.dmg`, Apple Silicon).
Optional lässt sich eine andere Adresse angeben (z. B. eine Testumgebung).

Lokal (Rust und Node nötig):

```bash
cd desktop
npm ci
npx tauri build                                   # Programm für das eigene System
APEX_PORTAL_URL=http://localhost:3020/ npx tauri dev   # gegen das Panel auf dem eigenen Rechner
```

## Für Kunden – bevor es verschickt wird

Das Programm ist noch **nicht signiert**. Dann gilt:

- **Windows:** SmartScreen zeigt „Der Computer wurde durch Windows geschützt“ → „Weitere Informationen“ → „Trotzdem ausführen“.
- **macOS:** Beim ersten Öffnen Rechtsklick → „Öffnen“ (oder Systemeinstellungen → Datenschutz & Sicherheit → „Dennoch öffnen“).

Für den Versand an Kunden sollte das wegfallen:

1. **macOS:** Apple Developer Program (99 USD/Jahr), Zertifikat „Developer ID Application“, Notarisierung. Tauri erledigt
   beides beim Bauen, wenn die Werte als GitHub-Secrets hinterlegt sind (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_PASSWORD`,
   `APPLE_TEAM_ID` …, siehe https://v2.tauri.app/distribute/sign/macos/).
2. **Windows:** ein Code-Signing-Zertifikat (z. B. Azure Trusted Signing oder ein OV/EV-Zertifikat), siehe
   https://v2.tauri.app/distribute/sign/windows/.

Erst danach lohnt sich auch ein automatisches Update im Programm (Tauri Updater) – nötig ist es selten, weil der Inhalt
ohnehin vom Server kommt.
