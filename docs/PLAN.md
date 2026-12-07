# Zona za klijente (Kundenpanel) – Plan und Stand

Zuletzt aktualisiert: 24.11.2026 (Etappe 8: „Dodaci“ und „Prijava greške“; Rechnung erst nach Leos Bestätigung) · Adresse: `https://portal.apexstackstudio.com`

## Leos Vorgaben (15.11.2026, wörtlich bzw. aus seinen Antworten)

- „ich möchte das alles aus dem control center also alle daten genommen werden“
- „das kunden pannel soll so wie wir angefangen haben was komplett eigenes sein“ (helles Design der neuen Website)
- „wenn ich über mein control center einen kunden anlege möchte ich das der kunde einen link kriegt worüber er sich dann auf der
  webseite registrieren kann“ – „ich trage über meiner app dann ein welche projekte seine sind und er sieht seine projekte und alle
  wichtigen daten und chat support und alles was wir noch geplant haben“
- Antworten auf die Fragen: Control-Center-Teil baut die **Control-Center-Sitzung** · **ein Chat je Kunde** · Kunde darf **Dateien
  hochladen, Angebote annehmen, Entwürfe freigeben** · App-Zahlen: **Downloads, aktive Nutzer, Zahlen aus seinem Geschäft** ·
  Einladung per **E-Mail und Link zum Kopieren** · Anmeldung mit **E-Mail und Passwort** · Adresse **portal.apexstackstudio.com** ·
  Ausfälle **offen mit Zeit und Dauer** · erster Kunde **Go4Y**.
- Dauerregeln: nach außen nur „Leo“ bzw. „mi“; nichts erfinden; nichts hochladen oder am Server ändern ohne Leos OK;
  Passwörter und Schlüssel tippt Leo selbst, nie im Chat.
- 23.11.2026: Der Kunde soll im Panel **Zusätze und Änderungen anfragen** (Katalog mit Bildern, kurzer Text, eigene Bilder); Leo
  schickt im Control Center ein Angebot mit Preis; der Kunde nimmt es im Panel an; mit der Annahme entsteht sofort eine Rechnung,
  die in seinem Profil unter „Ponude i računi“ liegt. Dazu: Der Kunde soll **Fehler melden** können, jede Meldung hat einen Stand.
- 24.11.2026 (ändert den Punkt davor): Die Rechnung entsteht **nicht mehr sofort bei der Annahme**, sondern erst, nachdem Leo sie in
  der Control-Center-App bestätigt hat („Račun potvrdi“). Bis dahin steht die Anfrage auf „angenommen“ ohne Rechnung.

## Schnittstelle (verbindlich)

1. **`docs/KUNDENPANEL-SCHNITTSTELLE.md`** – von der Control-Center-Sitzung, von Leo am 15.11.2026 übergeben. **Das gilt.**
   `/api/portal/v1`, Dienstschlüssel `cps_…` nur für die Einladung, Kundenschlüssel `cpk_…` je Panel-Benutzer (kommt einmal beim
   Einlösen der Einladung, wird im Panel verschlüsselt gespeichert). Gebaut sind dort (Fassung „15.11.2026, nachts“, noch nicht auf
   dem Server): Einladungen, `/me`, `/projects`, alle lesenden Endpunkte, **Chat**, **Dateien**, **Passwort-Mail**, `Idempotency-Key`.
   Offen: Angebote annehmen, Freigaben, App-Zahlen.
2. `docs/PANEL-DATENMODELL.md` – die Typen, mit denen die Oberfläche arbeitet (entsprechen der Schnittstelle; die noch nicht gebauten
   Teile nach unserer Vorgabe), und die Funktionen des Daten-Adapters (`mock` / `portalV1`).
3. `docs/VORGABE-CONTROL-CENTER.md` (Fassung 7 vom 24.11.2026) – unsere Wünsche an das Control Center; offen sind noch Angebot annehmen,
   Freigaben, App-Zahlen und neu die Anfragen „Zahtjevi“ (Abschnitt 14; Rechnung erst nach Leos Bestätigung in der App), die
   Fehlermeldungen „Greške“ (Abschnitt 15) und die Ticket-Brücke für Claude (Abschnitt 16). Das Panel verschickt selbst keine E-Mails (Einladung, „neue Nachricht“, Passwort-Mail kommen vom Control Center).

Hinweis: `ApexStackStudio-Control-Center/docs/CONTROL-CENTER-API.md` beschreibt die **interne** API für andere Programme
(ein Dienst-Benutzer, der alle Kunden sieht). Das Panel benutzt sie **nicht**.

Bis das Control Center auf dem Server liefert, läuft alles gegen **Beispieldaten** (`APEX_CC_MOCK=1`), die genau den Typen entsprechen.

## Aufbau

```
Kunde (Browser/Handy)
   │  Anmeldung E-Mail + Passwort (nur nach Einladung), Sitzung als httpOnly-Cookie
   ▼
Panel: Next.js auf dem Root-Server (Docker), öffentlich über nginx + TLS als portal.apexstackstudio.com
   │  eigene SQLite-Datei: Benutzer mit verschlüsseltem Kundenschlüssel (AES-256-GCM), Sitzungen, Passwort-Reset, Fehlversuche, Protokoll
   │  KEINE Fachdaten. Feste Server-Routen, kein Durchreicher.
   ▼
Control Center /api/portal/v1 (privat, http://127.0.0.1:4100) – einzige Quelle aller Daten; der Kunde ergibt sich allein aus dem Schlüssel
```

- **Technik:** Next.js 15 (App Router, Server-Komponenten, Route Handler), React 19, TypeScript streng, Tailwind v4 mit den Tokens der
  Website (`Webseite /SEO/src/app/globals.css`, Präfix `site-`), Schriften Bricolage Grotesque + Instrument Sans (next/font),
  next-intl ohne Sprache in der Adresse (Sprache aus dem Benutzerprofil: me/en/de), better-sqlite3, Argon2id, zod, vitest.
- **Bausteine wiederverwenden:** `Webseite /SEO/src/components/site/zone/*` (Reiter, Diagramme, Kennzahlen, CountUp) – in das Panel
  kopieren und von festen Beispieldaten auf Daten-Props umstellen (Achsen aus den Daten rechnen, Wochentage aus dem Datum).
- **Sicherheit:** Regeln aus Abschnitt 4 der Schnittstelle; dazu Kontosperre nach Fehlversuchen, Sitzungs-Token nur gehasht in der
  Datenbank, Herkunftsprüfung bei schreibenden Aufrufen, strenge Kopfzeilen (CSP, HSTS, kein Einbetten), überall `noindex`.
- **Kein Admin-Bereich im Panel.** Kunden, Einladungen, Projekte, Chat-Antworten: alles im Control Center.

## Was der Kunde sieht

| Bereich | Inhalt | Endpunkte |
|---|---|---|
| Pregled | Begrüßung, Ampel, „Čeka na tebe“ (offene Angebote, Freigaben, ungelesene Nachrichten), Projekte als Karten, Besucher und Erreichbarkeit im Überblick, offene Rechnungen | `/me`, `/overview`, `/projects` |
| Projekat (je Projekt) | Stand in Schritten, nächster Schritt; je nach Art: Website (Status, Erreichbarkeit, Ladezeit, Besucher) oder App (Version, Bewertung, Downloads, aktive Geräte), dazu Zahlen aus dem Geschäft | `/projects`, `/websites`, `/apps`, `/apps/usage`, `/activity` |
| Posjete | Verlauf 7–180 Tage, heute gegen gestern, Seiten, Länder, Herkunft, Geräte, Hinweis „bez posjetilaca iz EU“ | `/visitors…` |
| Dostupnost | Prozent, Balken je Tag, Ausfälle mit Beginn und Dauer, Antwortzeit | `/uptime` |
| Poruke | ein Chat mit ApexStack, Anhänge, Ungelesen-Zähler | `/chat/*` |
| Fajlovi | hochladen und herunterladen | `/files` |
| Dodaci (⏳) | Zusätze und Änderungen anfragen: Katalog mit Bildern (ohne Preise), Text, eigene Bilder; darunter die eigenen Anfragen mit Stand (Poslato → Ponuda → Prihvaćeno → Račun; „Račun“ erst, wenn Leo die Rechnung bestätigt hat), Angebot annehmen, zurückziehen | `/requests`, `/offers`, `/invoices`, `/files` |
| Prijava greške (⏳) | Fehler melden (Titel, Beschreibung, wo, Dringlichkeit, Screenshots); darunter die eigenen Meldungen mit Stand (Prijavljeno → U radu → Riješeno bzw. „Nije greška“), „Još ne radi“ öffnet wieder | `/issues`, `/files` |
| Ponude i računi | Angebote (ansehen, PDF, annehmen), Rechnungen (Status, PDF); die Rechnung zu einem angenommenen Angebot liegt hier, sobald Leo sie bestätigt hat | `/offers`, `/invoices` |
| Odobrenja | Entwurf freigeben oder Änderungen wünschen, mit Kommentar | `/approvals` |
| Izvještaji | Monatsberichte, PDF | `/reports` |
| Domeni i održavanje | Ablaufdaten, geplante und vergangene Wartungen | `/domains`, `/maintenance` |
| Podešavanja | Name, Passwort ändern, Sprache, E-Mail-Mitteilungen, abmelden | `/me/preferences` |

Das Menü richtet sich nach `features` aus `/me`. Leere Bereiche erscheinen nicht. `null` ist nie „0“ (z. B. Besucherzählung nicht eingerichtet).

## Etappen

| Nr. | Inhalt | Stand |
|---|---|---|
| 0 | Fragen an Leo, Plan, Vorgabe ans Control Center | fertig (15.11.2026) |
| 1 | Fundament: Projekt, Design-Tokens, Datenbank, Registrierung über Einladung, Anmeldung, Sitzungen, Passwort-Reset, Sprachen, Control-Center-Client mit Beispieldaten, Tests | fertig (15.11.2026): 160 Tests grün, Durchlauf in WebKit + Chromium (Bildschirm + iPhone); Adapter `portalV1` für alle im Control Center gebauten Endpunkte angebunden, aber noch nicht gegen das echte Control Center gelaufen |
| 2 | Lesende Bereiche: Pregled, Projekat, Posjete, Dostupnost, Ponude i računi (Ansicht), Izvještaji, Domeni i održavanje | fertig (15.11.2026), im Beispielmodus geprüft; gegen das echte Control Center noch nicht gelaufen |
| 3 | Mitmachen: Poruke (Chat), Fajlovi, Angebot annehmen, Odobrenja, Podešavanja | fertig (15.11.2026), im Beispielmodus geprüft; Angebote/Freigaben/App-Zahlen fehlen noch im Control Center |
| 4 | Prüfung: Safari- und Chrome-Technik, Bildschirm und Handy, drei Sprachen, Rechte (Kunde A sieht nie Kunde B), alle Fehlerfälle | im Beispielmodus fertig (15.11.2026): 336 Einheiten- + 14 HTTP-Tests, Browser-Läufe WebKit + Chromium × Bildschirm + iPhone × me/en/de (Details `docs/STATUS.md`); offen: Lauf gegen das echte Control Center (Etappe 6) |
| 5 | Server: Docker, nginx, TLS, `portal.apexstackstudio.com`, Sicherung, Überwachung | live seit 15.11.2026 (Leos OK), gleich gegen das echte Control Center (`127.0.0.1:4100`); Dateien in `deploy/`, Ablauf in `docs/STATUS.md` |
| 6 | Anschluss ans echte Control Center, Pilot Go4Y | offen, braucht den Control-Center-Teil |
| 7 | Website: „Prijava za klijente“ → Panel, altes `/portal`, `/login`, `/register` leiten um, Seite `/client-zone/` anpassen | offen, braucht Leos OK |
| 8 | „Dodaci“ (Zusätze anfragen → Angebot → Annahme → Leo bestätigt → Rechnung) und „Prijava greške“ (Fehler melden mit Stand) | im Panel gebaut gegen Beispieldaten (23.11.2026), geprüft mit Einheiten- und HTTP-Tests und am Beispielserver im Browser; **im Control Center offen** (Vorgabe Fassung 7, Abschnitte 6, 14, 15). **Ausgerollt am 24.11.2026 ist der Stand mit „Rechnung sofort“** (live unsichtbar, solange das Control Center die Schalter nicht meldet); die Änderung vom 24.11.2026 „Rechnung erst nach Leos Bestätigung“ ist im Panel gebaut und getestet, aber **noch nicht ausgerollt**. Offen bei Leo: Ob die Rechnungen in Montenegro fiskalisiert sein müssen (Buchhalter) |

## Befunde der Erkundung (15.11.2026)

- Altes Portal (Website, Supabase „apex“): dunkel, keine echten Kundenkonten. Wird durch das Panel ersetzt.
- Die 15-Minuten-Prüfung der Website-Aussage läuft wirklich (pg_cron im alten Backend); das Control Center prüft jede Minute.
- Keines der drei Kundensysteme hat eigene Analyse-Dienste. Go4Y: `go4y.net` läuft über Cloudflare (Besucherzahlen möglich),
  Apps in der Testphase. Details und Tabellen: `docs/VORGABE-CONTROL-CENTER.md`, Abschnitt 8.
