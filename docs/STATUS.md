# Zona za klijente – Stand

Zuletzt aktualisiert: 23.11.2026 („Dodaci“ und „Prijava greške“, siehe die beiden Abschnitte am Ende) · Etappen 1–3 sind gebaut,
Etappe 4 (Prüfung) ist im Beispielmodus abgeschlossen – siehe Abschnitt „Etappen 2 bis 4 – Abschluss“ unten. Nichts ist veröffentlicht, nichts liegt auf einem Server, es gibt
noch keinen Commit (nur `git init`).

Schnittstelle, nach der gebaut wurde: `docs/KUNDENPANEL-SCHNITTSTELLE.md`, Fassung „15.11.2026, nachts“
(`/api/portal/v1`, Dienstschlüssel `cps_…`, Kundenschlüssel `cpk_…` je Panel-Benutzer). Dazu `docs/PANEL-DATENMODELL.md`.

## Fertig (Etappe 1)

**Projekt:** Next.js 15.5 (App Router, React 19, TypeScript streng), Tailwind v4, next-intl ohne Sprache in der Adresse,
better-sqlite3, Argon2id, zod, vitest. Entwicklungs-Port 3020.

**Design:** Farben, Schriftgrade, Radien und Schatten der Website (`site-…`), Bricolage Grotesque + Instrument Sans über
`next/font`. Heller warmer Grund, Orange nur als Akzent, Text auf Orange dunkel. Handy und Bildschirm.

**Konten und Sitzungen** (`src/server/auth.ts`, `session.ts`, `ratelimit.ts`)
- Registrierung nur über Einladung: Einladung wird auf dem Server geprüft, Kunde und E-Mail kommen aus der Einladung,
  der Kundenschlüssel wird verschlüsselt gespeichert (AES-256-GCM, an das Konto gebunden), danach ist man angemeldet.
- Anmeldung, Abmeldung, Passwort ändern, Passwort zurücksetzen (Link 60 Minuten, einmalig, beendet alle Sitzungen).
- Sitzungs-Token nur als SHA-256 in der Datenbank; Cookie `httpOnly`, `sameSite=lax`, `secure` außer auf localhost
  (dann zusätzlich mit Präfix `__Host-`), 30 Tage gleitend.
- Kontosperre: 5 Fehlversuche je E-Mail in 15 Minuten → 15 Minuten Sperre. Dazu Bremse je IP-Adresse.
  „E-Mail unbekannt“ und „Passwort falsch“: gleiche Meldung, gleiche Rechenzeit.
- Protokoll (`audit`) ohne Passwörter, Token, Schlüssel.

**Datenschicht** (`src/server/cc/`)
- Fester Satz von Funktionen (`panel-data.ts`), kein Durchreicher. Seiten bekommen die Datenschicht nur an das
  angemeldete Konto gebunden (`panelFor`); es gibt keinen Parameter „Kunde“.
- Adapter `portalV1`: alle im Control Center gebauten Endpunkte angebunden – Einladung (lookup, redeem), Passwort-Mail,
  `/me`, `PATCH /me/preferences`, `/overview`, `/projects`, `/websites`, `/uptime`, `/visitors`, `/visitors/:siteId`,
  `/visitors/today`, `/domains`, `/maintenance`, `/apps`, `/invoices` (+ PDF), `/reports` (+ `/:month`, PDF), Chat
  (Nachrichten, Neues, Senden, Gelesen), Dateien (Liste, Hochladen, Herunterladen). Jeder POST mit Kundenschlüssel
  trägt einen `Idempotency-Key`. Zeitlimit 10 s, Weiterleitungen werden nicht verfolgt, jede Antwort läuft durch ein
  Schema (unbekannte Felder fallen weg). **Gegen das echte Control Center ist der Adapter noch nicht gelaufen** – geprüft
  ist er gegen einen nachgebauten HTTP-Server im Test.
- Noch nicht im Control Center: Angebote, Freigaben, App-Nutzung, Aktivität → `portalV1` meldet „noch nicht verfügbar“.
- Adapter `mock`: alles vorhanden, zwei Beispielkunden, schaltbare Fehlerfälle, eigene Datei `.data/mock.json`.
- Fehler: eine Klasse `CcError`. 401 → alle Sitzungen des Kontos enden. 429/5xx/Zeitlimit → neutrale Meldung, die
  Sitzung bleibt. Schlüssel erscheinen in keiner Meldung und keinem Protokoll.
- Kleiner Zwischenspeicher je Konto (1–10 Minuten je nach Funktion; Chat und Dateien nie).

**Passwort-Mail** (`src/server/mail.ts`): Treiber `controlCenter` (Betrieb: das Control Center verschickt) und `file`
(Entwicklung: `.data/outbox/`). Der Besucher bekommt immer dieselbe Antwort, auch wenn der Versand scheitert.

**Seiten:** `/prijava`, `/registracija?t=…` (auch: ungültig, nicht prüfbar, zu viele Versuche), `/lozinka/zaboravljena`,
`/lozinka/nova?t=…`, `/` (Begrüßung, Projekte als Karten), Platzhalter für alle Bereiche und für `/projekti/<id>`,
404 innen und außen, Fehlerseite. Kopfzeile mit Marke, Kunde, Benutzer-Menü (Sprache, Abmelden); seitliche Navigation am
Bildschirm, untere Leiste am Handy (vier Bereiche + „Više“). Navigation nach `features`.

**Sicherheit:** CSP mit Nonce je Anfrage (Produktion ohne `unsafe-inline`/`unsafe-eval`), kein Einbetten, `nosniff`,
`Referrer-Policy: same-origin`, überall `noindex` (Kopfzeile, Meta, robots.txt), HSTS bei https. Herkunftsprüfung in
jeder Server-Aktion und in jedem schreibenden Route-Handler.

**Texte:** `src/messages/{me,en,de}.json`, gleiche Schlüssel. me: ijekavisch, Latinica, „ti“. de: „Sie“.

## Geprüft

| Was | Ergebnis |
|---|---|
| `npx tsc --noEmit` | ohne Fehler |
| `npm run build` | ohne Fehler |
| `npm test` (vitest) | 160 Tests grün: 148 Einheiten + 12 HTTP gegen einen eigenen Entwicklungsserver (Stand Etappe 1; aktuell siehe unten) |
| `npm run test:http:prod` | 12 Tests grün gegen den gebauten Server (strenge CSP, Token-Prüfung in jeder Antwort) |
| Durchlauf im Browser | WebKit und Chromium, je Bildschirm (1440×900) und iPhone-15-Profil; gegen den Entwicklungsserver und gegen den gebauten Server (strenge CSP): 8 Läufe, 0 Auffälligkeiten, 0 Konsolenmeldungen der Seite |

Bildschirmfotos des letzten Durchlaufs (188 Stück, nicht im Repository): `.data/screenshots/gebauter-server/` und
`.data/screenshots/entwicklungsserver/`, jeweils mit `bericht.json`.

Die Tests decken ab: Verschlüsselung, Passwort-Hash, Sitzung (anlegen, verlängern, ablaufen, abmelden), Kontosperre,
Einladung (einmalig, abgelaufen, falsch), Passwort-Reset (einmalig, abgelaufen), Fehlerübersetzung (401 → abgemeldet,
429/500 → neutral), Rechtetrennung (Kunde A sieht nie Kunde B – über die Datenschicht und über HTTP), Beispieldaten
(Summen passen zusammen, entsprechen den Schemas), Texte (gleiche Schlüssel), Herkunftsprüfung, Kopfzeilen, und dass
keine Seiten- oder API-Antwort `cpk_`, `cps_` oder ein Sitzungs-Token im Klartext enthält.

Der Browser-Durchlauf (`tests/browser/durchlauf.py`) spielt: Einladungslink → Registrierung → Startseite → Sprachwechsel
→ Bereiche → Abmelden → Anmelden → falsches Passwort (Meldung, Sperre) → Passwort vergessen (Mail im Postausgang) →
neues Passwort → Anmelden; ungültige, abgelaufene, eingelöste Einladung; benutzter Reset-Link; 404; alles per Tastatur;
„Bewegung reduzieren“; kein seitliches Überstehen bei 320, 393, 768, 1024, 1440 px.

## Bekannte Eigenheiten

- **Entwicklungsserver und Sitzungs-Token:** `next dev` hängt an jede Seite Fehlersuch-Daten für die React-Werkzeuge;
  darin stehen auch Kopfzeilen und Cookies der eigenen Anfrage – also das eigene Sitzungs-Token. Das ist ein Verhalten
  von Next/React im Entwicklungsmodus und betrifft nur den eigenen Rechner. Der gebaute Server gibt das Token nirgends
  aus (Test `test:http:prod`). **Das Panel deshalb nie mit `next dev` öffentlich betreiben.**
- **Datenschicht und automatisches Neuladen:** Nach Änderungen in `src/server/cc/` den Entwicklungsserver neu starten.
- **npm audit:** 2 Meldungen zu PostCSS in Next 15 (Verarbeitung der eigenen CSS-Dateien beim Build). Die Behebung
  verlangt Next 16 – bewusst nicht gemacht, weil Next 15 vorgegeben ist.
- **Bildschirmfotos in WebKit:** Playwright legt für jedes Foto kurz ein eigenes Stylesheet in die Seite; die strenge
  CSP des gebauten Servers weist es ab und der Browser meldet das. Der Durchlauf zählt diese Meldungen getrennt
  (`werkzeug` in `bericht.json`) und lässt sie nur während eines Fotos gelten – von der Seite selbst kommt keine.
- **Glas-Unschärfe der Kopfzeile** lässt sich mit Playwright-WebKit nicht abbilden (dort ohne Unschärfe). Die Leiste ist
  deshalb deckender als auf der Website (0,92), die untere Leiste ganz deckend.

## Offen

**Vor dem Betrieb (Etappe 5/6):**
1. `PORTAL_ORIGIN` muss genau der Adresse entsprechen, die das Control Center als `PORTAL_URL` kennt – sonst lehnt es
   Links in der Passwort-Mail ab (400).
2. Hinter nginx `PORTAL_TRUST_PROXY=1` setzen und `X-Real-IP` durchreichen. Ohne das kennt das Panel die Adresse der
   Besucher nicht; die Bremsen je IP-Adresse sind dann aus (die Sperre je E-Mail gilt weiter).
3. `APEX_CC_KEY_SECRET` sicher aufbewahren und mitsichern. Geht es verloren, sind alle gespeicherten Kundenschlüssel
   unbrauchbar.
4. Für Datei-Uploads (Etappe 3): nginx `client_max_body_size 26m`; im Panel braucht es dafür einen eigenen Route-Handler.
5. Erster Lauf des Adapters `portalV1` gegen das echte Control Center (Testkunde), sobald es auf dem Server ist.

## Entscheidungen, wo die Vorgaben offen waren

- **Formulare als Server-Aktionen** (gehen auch ohne JavaScript), Route-Handler nur für `/api/…`. Beides prüft die Herkunft.
- **401 vom Control Center** beendet alle Sitzungen des Kontos. Bei der Anmeldung wird der Schlüssel frisch geprüft:
  401 → Anmeldung abgelehnt („Pristup je isključen“), eine Störung dort verhindert die Anmeldung nicht.
  Ein abgelehnter **Dienst**schlüssel ist eine Störung des Panels, kein Grund zum Abmelden.
- **Sprache:** maßgeblich ist das Konto im Panel; das Control Center wird beim Wechsel mitgezogen (darf fehlschlagen).
  Die Registrierungsseite erscheint in der Sprache des Kunden aus der Einladung, solange niemand umgestellt hat.
- **`stage`** hat laut Schnittstelle vier Werte; die Karte zeigt drei Schritte (Planung, Entwicklung, Live), „pausiert“
  als Schild. Feiner über `progressPercent` und `nextStep`.
- **App-Projekt:** Projekte vom Typ `ios_app`/`android_app` heißen auf der Karte beide „Aplikacija“; die Plattformen
  kommen in Etappe 2 aus `/apps`.
- **Datum** mit kurzem Monatsnamen („20. nov“), weil der ausgeschriebene Monat im Montenegrinischen gebeugt werden müsste.
- **Einladungen:** Das Panel hält Abstand zur Grenze des Control Centers (10 Aufrufe pro Minute für das ganze Panel):
  höchstens 6 Prüfungen pro Minute, Prüfen + Einlösen zusammen höchstens 9; eine geprüfte Einladung wird 2 Minuten gemerkt.
- **Zwischenspeicher:** 1 Minute für `/me`, Überblick, Projekte, Websites, Erreichbarkeit; 5 Minuten für Besucher und
  Wartungen; 10 Minuten für Domains, Apps, Berichte; 2 Minuten für Rechnungen. Abgeleitet aus den Grenzen und den
  Angaben „stündlich aktualisiert“ der Schnittstelle.
- **Links ohne Vorabladen** (`src/components/Link.tsx`): Jede Seite hängt an der Sitzung und wird frisch gerechnet;
  Vorabladen brächte nichts, kostete aber je Seitenaufruf rund zehn Anfragen und füllt in Safari die Konsole mit
  Meldungen über abgebrochene Abrufe.
- **Nach Anmeldung und Registrierung beginnt die Startseite oben** (Next behielte sonst die Scroll-Position des Formulars).
- **Bremsen je IP-Adresse greifen nur, wenn die Adresse bekannt ist** (`PORTAL_TRUST_PROXY=1`). Sonst gäbe es einen
  gemeinsamen Zähler für alle Besucher, und ein Einzelner könnte allen die Anmeldung sperren.
- **`requireUser()`** steht in `src/server/request.ts` (braucht Cookies der laufenden Anfrage); `auth.ts` bleibt frei von
  Next und lässt sich so ohne Server testen.
- **Untere Leiste am Handy:** Überblick, Nachrichten, Finanzen, Freigaben + „Više“; kurze Namen, damit nichts abgeschnitten wird.
- **Zweiter Beispielkunde** heißt „Drugi Primjer d.o.o.“ (nicht „… Test …“), damit der Rechte-Test Namen sicher unterscheidet.

## Fragen

**An Leo**
1. Lädt Leo eine Adresse erneut ein, für die es im Panel schon ein Konto gibt (z. B. nach einer Sperre), sagt das Panel
   heute „Za ovu e-mail adresu već postoji nalog“ und löst die Einladung nicht ein. Soll eine neue Einladung ein
   bestehendes Konto neu verbinden dürfen (neuer Schlüssel, neues Passwort)?
2. Die Fußzeile der Anmeldeseiten verlinkt nur auf `apexstackstudio.com`. Sollen Impressum/Datenschutz dazu?

**An die Control-Center-Sitzung**
1. `GET /reports/:month`: Aufbau des JSON ist noch nicht beschrieben (das Panel hält den Typ offen).
2. Form des Einladungs-Tokens (Länge, Zeichen)? Das Panel lässt 20–200 URL-sichere Zeichen durch.
3. Ist `user.id` aus `/me` dieselbe Kennung wie `userId` aus `redeem`? Das Panel schickt `userId` aus `redeem` an
   `/users/password-reset-mail`.
4. Gilt die Grenze von 10 Aufrufen pro Minute für `/invitations/*` je Dienstschlüssel (also für alle Besucher zusammen)?
   Dann kann jemand mit ausgedachten Links die Registrierungsseite für andere kurz blockieren („Previše pokušaja“).
   Das Panel bremst je IP-Adresse vor, ganz verhindern kann es das nicht.
5. Ein App-Projekt mit iOS und Android: ein Projekt mit zwei Apps oder zwei Projekte?

## Etappen 2 bis 4 – Abschluss (15.11.2026)

Die Bau-Aufträge der Nacht (lesende Bereiche, Bereiche zum Mitmachen) waren vom Nutzungslimit unterbrochen worden. Danach
wurde alles durchgesehen, im Browser durchgespielt, nachgebessert und abgeschlossen.

**Bereiche (alle gebaut, im Beispielmodus geprüft)**
- Pregled: Begrüßung, Ampel, „Čeka na tebe“ (offene Angebote, Freigaben, ungelesene Nachrichten), Kennzahlen, Projekte
  mit Schritten, Rechnungen und Termine.
- Projekat: Stand in Schritten, nächster Schritt; Website (Status, Erreichbarkeit, Ladezeit, PageSpeed, Besucher) bzw.
  App (Version, Bewertung, Downloads, aktive Geräte, Verlauf) und Zahlen aus dem Geschäft; Zeitraum 7/30/90 Tage.
- Posjete (Zeitraum 7–180, Website-Umschalter, heute gegen gestern, Details der letzten 7 Tage, Hinweis „ohne EU“,
  eigener Zustand „keine Zählung“), Dostupnost (Tagesbalken, Ausfälle mit Beginn und Dauer), Domeni i održavanje,
  Izvještaji (Monat wählen, Ansicht, PDF in drei Sprachen).
- Poruke (ältere nachladen, alle 5 s Neues, Anhänge, gelesen melden, „nicht gesendet“ mit Wiederholen, Ungelesen-Marke
  in der Navigation etwa alle 60 s), Fajlovi (hochladen mit Projekt und Art, zu groß / falscher Typ, Filter,
  herunterladen), Ponude i računi (Angebot ansehen, PDF, annehmen mit Rückfrage, 409 = schon beantwortet; Rechnungen
  mit PDF), Odobrenja (freigeben, Änderungen wünschen mit Pflichtkommentar), Podešavanja (Sprache, E-Mail-Mitteilungen,
  Passwort ändern, abmelden, überall abmelden).

**In diesem Durchgang ergänzt bzw. behoben**
- `package.json`: Befehl `npm run mock:reply` (Antwort von „Leo“ in den Beispiel-Chat einspielen); README entsprechend.
- `src/app/api/reports/[month]/pdf/route.ts`: prüft jetzt `features.reports` (404 wie die Seite) – vorher hätte ein Kunde
  ohne Berichte das PDF direkt abrufen können, sobald das Control Center es liefert.
- `src/components/panel/read/ui.tsx`: Seitenkopf zeigt auf allen Seiten den Namen des Kunden darüber (vorher nur Pregled
  und die Bereiche zum Mitmachen).
- `src/components/charts/TimeChart.tsx`, `ProjectView.tsx`: Legende auch bei nur einer Reihe (App ohne Downloads in der
  Testphase – sonst war nicht zu erkennen, was die Kurve zeigt).
- `src/app/(panel)/fajlovi/page.tsx`: am Handy zwei Zeilen je Datei (kein Trennpunkt mehr am Zeilenende).
- `src/components/panel/write/approvals/RespondApproval.tsx`: Knöpfe am Handy volle Breite (vorher ungleich breit).
- Beispieldaten (`mock/adapter.ts`): SSL-Ablauf 21:59 UTC statt 23:59 UTC – sonst stand auf Pregled „15. jan“ und auf
  Domeni „16. jan“ (Mitternacht in Podgorica). Wirkt im laufenden Entwicklungsserver erst nach einem Neustart.
- Tests: `tests/http/portal.test.ts` um zwei Prüfungen über HTTP erweitert (siehe unten); Browser-Skripte finden den
  Absenden-Knopf über seinen Namen (der Sprachumschalter ist auch ein Submit-Knopf), laufen auch gegen einen anderen
  Server als den aus `.env.local` (`--base`), und die Fokus-Prüfung in `lesen.py` geht auch mit den gekürzten
  Klassennamen des gebauten Servers.

**Geprüft**

| Was | Ergebnis |
|---|---|
| `npx tsc --noEmit` | ohne Fehler |
| `npm test` | 350 Tests grün (29 Dateien): 336 Einheiten + 14 HTTP gegen einen eigenen Entwicklungsserver |
| `npm run build` | ohne Fehler (mit `PORTAL_DIST_DIR=.next-build`, weil der laufende Entwicklungsserver `.next` benutzt; Ordner danach gelöscht) |
| `npm run test:http:prod` | 14 Tests grün gegen den gebauten Server (strenge CSP, Rechtetrennung, Herkunft, keine Schlüssel/Token in Antworten) |
| `tests/browser/mitmachen.py` (Entwicklungsserver) | WebKit + Chromium × Bildschirm 1440×900 + iPhone 15 × me/en/de = 12 Läufe, 0 Auffälligkeiten, 0 Konsolenmeldungen (330 Bildschirmfotos) |
| `tests/browser/lesen.py` (Entwicklungsserver) | Chromium Bildschirm + iPhone: 0 Auffälligkeiten. WebKit: alles grün bis auf zwei Meldungen beim schnellen Seitenwechsel im Schritt „Bewegung reduzieren“ (Turbopack-HMR-Datei und abgebrochener Abruf `/api/chat/unread`), in einem zweiten Lauf unter Last zusätzlich eine Zeitüberschreitung im Schritt „ohne JavaScript“ – nur im Entwicklungsserver, am gebauten Server nicht |
| `tests/browser/lesen.py` (gebauter Server, strenge CSP) | WebKit + Chromium × Bildschirm + iPhone: 4 Läufe, 0 Auffälligkeiten (u. a. „Bewegung reduzieren“, ohne JavaScript, Fokus). Dazu `mitmachen.py` am gebauten Server für iPhone/me in WebKit und Chromium: 0 Auffälligkeiten (die Meldungen der strengen CSP zu Playwrights Foto-Stylesheet werden als Werkzeug gezählt, auch wenn sie bis 1,5 s nach dem Foto eintreffen) |

Geprüft wurden dabei u. a.: Registrieren über Einladung, alle Bereiche, Zeiträume/Website/Monat umschalten, Bericht-PDF,
Nachricht mit Enter bzw. Umschalt+Enter (am Handy Knopf), doppeltes Senden, Anhänge (erlaubt / zu groß / falscher Typ),
ältere nachladen, Antwort einspielen → Marke „neu“ und Ungelesen-Marke, gelesen, Senden scheitert → erneut senden,
Text mit HTML erscheint als Text, Datei hoch- und herunterladen, Angebot annehmen und zweiter Versuch (409), Freigabe
mit Pflichtkommentar und Freigeben, Sprache wechseln, E-Mail-Mitteilungen, Passwort ändern (falsch, richtig, andere
Sitzung endet), überall abmelden, Tastatur, „Bewegung reduzieren“, ohne JavaScript, kein seitliches Überstehen bei
320/393/768/1024/1440 px, Chat-Eingabefeld am Handy über der unteren Leiste und über der Tastatur.

**Rechtetrennung über HTTP** (neu in `tests/http/portal.test.ts`, läuft gegen Entwicklungs- und gebauten Server):
- Kunde A mit Kennungen/Nummern von Kunde B und umgekehrt: Datei-Download, Rechnungs-PDF, Angebots-PDF, Bericht-PDF →
  immer `404 not_found` ohne Anhang; Angebot annehmen und Freigabe beantworten mit A's Nummer/Kennung als B → 404, danach
  kann A beides noch genau einmal beantworten (also keine Wirkung); Chat mit fremder Datei → 400; fremde Chat-Zeiger
  zeigen keine fremden Nachrichten; „gelesen“ von B ändert A's Zähler nicht; Hochladen in ein fremdes Projekt → 400,
  eigene Datei für B unsichtbar.
- Alle schreibenden Routen (Chat senden, gelesen, Datei hochladen, Angebot annehmen, Freigabe, Abmelden) mit fremder,
  `null`- oder fehlender Herkunft → `403 forbidden`, nichts ändert sich.
- Grenze: Im Beispielmodus hat nur Kunde A Angebote und Freigaben; dass B's eigene Angebote für A unerreichbar sind,
  ist auf Ebene der Datenschicht getestet (`tests/unit/rights.test.ts`), über HTTP greift bei B schon die Bereichssperre.

**Bekannt, nicht geändert**
- In den Kacheln am Handy werden lange deutsche Wörter getrennt („ERREICH-BARKEIT“) – gewollt (Silbentrennung), nichts
  abgeschnitten.
- Die Bildschirmfotos dieses Durchgangs liegen in `.data/screenshots/pruefung/` (nicht im Repository).

**Echte Anbindung (Stand 08:10, unverändert):**
- Echte Anbindung: Der Dienstschlüssel liegt lokal in `.env.real` (von Leo per Befehl kopiert, Rechte 600, von git ignoriert). Geprüft:
  `POST /invitations/lookup` über das Tailnet (`https://apex-root.tail65c0b4.ts.net/api/portal/v1`) antwortet mit dem Schlüssel `404 not_found`
  auf einen Fantasie-Token – die Verbindung steht. Für den echten Durchlauf fehlt eine Einladung für den Testkunden „Test d.o.o.“.

## Etappe 5 – Server (15.11.2026, mit Leos OK)

- **DNS:** Cloudflare, A-Eintrag `portal` → 45.93.250.166, nur DNS (kein Proxy).
- **Server:** Root-Server 45.93.250.166. Code in `/opt/apex-portal`, Container `apex-portal` (Image `apex-portal:latest`,
  Node 24, `network_mode: host`, hört nur auf `127.0.0.1:3020`, `restart: unless-stopped`, Healthcheck auf `/prijava`).
  Datenbank in `/var/lib/apex-portal/portal.db`.
- **Einstellungen:** nur `/etc/apex-portal/env` (Rechte 600): `APEX_CC_URL=http://127.0.0.1:4100/api/portal/v1`,
  `APEX_CC_SERVICE_KEY`, `APEX_CC_KEY_SECRET` (auf dem Server erzeugt, nie ausgegeben; Sicherung
  `/root/apex-portal-sicherung/APEX_CC_KEY_SECRET`), `PORTAL_ORIGIN=https://portal.apexstackstudio.com`,
  `PORTAL_TRUST_PROXY=1`, `MAIL_DRIVER=controlCenter`. Kein Beispielmodus.
- **nginx:** `/etc/nginx/sites-available/apex-portal` (Vorlage `deploy/nginx-portal.conf`), Let's Encrypt (webroot,
  ECDSA, erneuert sich selbst, gültig bis 13.02.2027), `client_max_body_size 26m`, X-Real-IP = echte Besucher-IP.
- **Neu ausrollen:** `./deploy/deploy.sh` (rsync → `docker compose build` → `up -d` → Prüfung über https).
  Einmalige Einrichtung: `deploy/server-einrichten.sh` (mehrfach ausführbar).
- **Geprüft:** https 200, HSTS, strenge CSP mit Nonce, http → https, Port 3020 von außen zu, erfundener Einladungslink
  → „Pozivnica ne važi“ (= Dienstschlüssel und Verbindung zum Control Center gehen), Protokoll ohne Fehler.

**Neu: „Link schon benutzt“** (Leos Wunsch 15.11.2026). Das Control Center löscht eine Einladung beim Einlösen, deshalb
merkt sich das Panel eingelöste Links selbst (Tabelle `used_invitations`, nur SHA-256). Benutzter Link oder schon
vorhandenes Konto zur eingeladenen Adresse → eigene Seite mit Animation (Pozivnica mit Gesicht, Stempel
„ISKORIŠĆENO“, danach Grinsen und Zwinkern; `src/components/auth/UsedInviteScene.*`), Knopf „Prijavi se“.
Impressum/Datenschutz auf der Anmeldeseite: vorerst nicht (Leo).

## Sortierte Ansicht für Kunden ohne Technik-Wissen (15.11.2026, Leos Wunsch)

- **Startseite:** statt „Tvoji projekti“ drei Abschnitte (leere fallen weg): **Sajtovi** (website, web_app),
  **Aplikacije** (eine Karte je App – iPhone und Android derselben App zusammen, je Plattform Stand im Store in
  einfachen Worten mit kleinem Fortschritt, Bewertung, Downloads 30 Tage, nächster Schritt nur einmal) und
  **Sistem u pozadini** (api, database, software, other: Name, einfache Beschreibung, „Radi / Ne radi / Bez
  provjere“, Dostupnost 30 Tage). Gruppierung und Ableitungen in `src/components/panel/read/sort.ts`.
- **Neue Seite `/aplikacije`** (Navigation „Aplikacije“, nur mit `features.apps`): je App ein Abschnitt (Anker =
  Name ohne Sonderzeichen), je Plattform eine Karte mit **Weg in den Store** (U izradi · Testiranje · Provjera ·
  Odobreno · U prodavnici), einem klaren Satz zum Stand (z. B. „Apple je odobrio verziju 1.0. Objava: 17. nov.“),
  bei Updates der Version, die Nutzer gerade haben, Bewertung, Downloads, aktive Geräte, Verlauf, den neuesten
  Bewertungen (ohne Namen) und dem Link in den Store. Dieselbe Karte steht auf der Projektseite einer App.
- **Projektseite** von Technik-Projekten: Erklärsatz und Stand des zugehörigen Monitors.
- **Dostupnost:** Monitore und Ausfälle getrennt in „Sajtovi“ und „Sistem u pozadini“, bei der Technik mit dem
  Projektnamen statt der Adresse.
- **Neue Felder (alle ⏳, freiwillig, fehlertolerant):** `PortalApp.group`, `PortalApp.store`
  (`state` development|testing|in_review|approved|rejected|live|removed, `since`, `version`, `releaseAt`,
  `liveVersion`, `liveSince`), `PortalApp.latestReviews` (max. 3, ohne Verfasser), `monitors[].projectId`,
  `monitors[].kind`. Ohne sie leitet das Panel ab: Store aus `published`, Gruppe aus dem Projektnamen ohne
  „(iOS)/(Android)“, Monitor-Art über Projekt bzw. Domain. Beispielfälle `no_store`, `no_monitor_kind`.
- **Beispieldaten K-9001:** zusätzlich „Aplikacija za vozače (iOS/Android)“ (freigegeben mit Termin / in
  Prüfung), Update 1.0.2 der Test-App in Prüfung, Bewertungen, Projekt „Server za aplikacije“ mit eigenem Monitor.
- Browser-Prüfung: `tests/browser/apps.py` (Bilder in `.data/screenshots/apps-sortierung/`).
- **Nachtrag (CC-Fassung mit Abschnitt 0b/13):** `/projects.customerName` („Name im Panel“) wird überall angezeigt
  (`customerName ?? name`) und bestimmt die App-Gruppe (gleicher Name = eine Gruppe; Groß-/Kleinschreibung und
  Satzzeichen egal wie im CC). `GET /apps/usage` ist in `portalV1` angebunden (Schema, Zwischenspeicher 10 min, Test
  gegen den nachgebauten Server). Google Play hat keinen Prüf-Schritt: Android zeigt vier Schritte (U izradi ·
  Testiranje · Objava · U prodavnici), `approved` heißt dort gestaffelte Veröffentlichung. Länder der Bewertungen
  kommen dreistellig (`MNE`) und werden als Landesname der Sprache gezeigt (unbekannt → weggelassen). Downloads
  `null` → „još nema brojeva“, Gesamtzahl nur, wenn bekannt, kein leeres Diagramm.
- **Animierter Server (Leos Wunsch):** Technik im Hintergrund als Karte mit animiertem Dedicated Server
  (`ServerScene.tsx` + `.module.css`: Rack mit drei Einschüben, Lüfter, LEDs in unregelmäßigem Takt, flackernde
  Aktivität, wandernde Licht-Leiste, Datenpunkte zu Handy und Browser). Läuft = grün mit Datenfluss, gestört = rot,
  Fluss steht, Warnzeichen und „Radimo na tome“, ohne Prüfung = grau und still. „Bewegung reduzieren“ = Endbild.
  Dazu Name, Laien-Satz, Stand, Dostupnost 30 dana, letzter Ausfall. Beispielfall `system_down`.

## Dodaci (in Arbeit)

**Stand 24.11.2026: im Panel gebaut gegen Beispieldaten · im Control Center offen · ausgerollt ist der Stand vom 23.11.
(„Rechnung sofort“); die Änderung vom 24.11. („Rechnung erst nach Leos Bestätigung“) ist gebaut, aber noch nicht ausgerollt.**

Leos Wunsch vom 23.11.2026: Der Kunde fragt im Panel Zusätze und Änderungen an (Katalog mit Bildern, Text, eigene
Dateien), bekommt ein Angebot mit Preis, nimmt es im Panel an; die Rechnung liegt danach unter „Ponude i računi“.
**Leos Entscheidung vom 24.11.2026:** Die Rechnung entsteht nicht mehr sofort bei der Annahme, sondern erst, nachdem Leo
sie in der Control-Center-App bestätigt hat (siehe den Abschnitt „Rechnung erst nach Leos Bestätigung“ am Ende).
Gebaut ist nur das Panel; die Vorgabe fürs Control Center steht in `docs/VORGABE-CONTROL-CENTER.md`
(Fassung 7, Abschnitte 6 und 14). Im Live-Panel ändert sich nichts, solange `/me` kein `features.requests` liefert.

- [x] Typen, Schemas, Datenschicht (mock + portalV1), Zwischenspeicher, Tests dazu (`tests/unit/requests-data.test.ts`)
- [x] Route-Handler (`/api/requests`, `/api/requests/<id>/withdraw`, Annahme mit Rechnungsnummer), Tests `tests/unit/write-requests-api.test.ts`
- [x] Seite `/dodaci` mit Katalog (16 Einträge, je eine eigene Zeichnung), Formular, Liste; Navigation; Texte me/en/de (`src/messages/<sprache>.addons.json`), Tests `tests/unit/addons-catalog.test.ts`
- [x] Skript `npm run mock:offer` (Leos Seite: Angebot zu einer Anfrage, `--invoice` = Rechnung bestätigen, `--decline` = ablehnen)
- [x] HTTP-Tests (`tests/http/portal.test.ts`): anlegen, 400, 404 (Kunde A ↔ B), 401, 403, zurückziehen, Annahme (noch keine Rechnung) → Leos Bestätigung → Rechnung in der Liste
- [x] Doku: Vorgabe Fassung 7, `PANEL-DATENMODELL.md`, `PLAN.md` (Etappe 8), README

**Was gebaut ist**
- **Seite `/dodaci`** („Dodaci i izmjene“, Navigation „Dodaci“ mit Puzzle-Symbol, nur mit `features.requests`; Handy-Leiste: Rang nach
  „Ponude i računi“): Projektwahl bei mehreren Projekten, Katalog als Kacheln mit Bild (Mehrfachauswahl, `aria-pressed`), Textfeld
  (Pflicht bei „Nešto drugo“, jeder „Izmjena“ und „Nova funkcija“; Zähler bis 2000), bis zu 10 eigene Dateien (Bausteine des Bereichs
  „Fajlovi“, Art `material`, dem Projekt zugeordnet), „Pošalji zahtjev“. Darunter „Tvoji zahtjevi“ mit Stand in vier Schritten
  (Poslato → Ponuda → Prihvaćeno → Račun), Angebot mit Betrag, „gültig bis“, PDF und „Prihvati ponudu“ direkt in der Karte; nach der
  Annahme sind drei Schritte erledigt und „Račun“ ist offen („Račun stiže čim ga potvrdimo“), nach Leos Bestätigung „Račun (PDF)“ und
  Verweis auf „Ponude i računi“; „Povuci zahtjev“ mit Rückfrage, Antwort von ApexStack.
- **Katalog** fest im Panel (`src/components/panel/write/addons/catalog.ts`), Quelle allein der Abschnitt „Dodaci“ der Preisliste –
  **ohne Preise**. Website: 12 Einträge, App: 3, dazu „Nešto drugo“. Die Bilder sind eigene Inline-SVGs (`AddonArt.tsx`), nur mit den
  Farb-Variablen des Panels, ohne Inline-Styles (strenge CSP).
- **Titel** setzt der Server aus dem Katalog in der Sprache des Benutzers; der Browser nennt nur Kennungen.
- **Doppelklick-sicher:** ein Idempotency-Key je Entwurf; ändert sich der Entwurf, gibt es einen neuen.
- **Annahme → Bestätigung → Rechnung (seit 24.11.2026):** `POST /api/offers/<nr>/accept` gibt `invoiceNumber: null` zurück; der Hinweis
  sagt „Račun stiže u tvoj profil čim ga potvrdimo“. Im Beispielmodus entsteht die Rechnung erst mit
  `npm run mock:offer -- <kennung> --invoice` (offen, fällig in 14 Tagen). Nennt das Control Center die Rechnung doch schon bei der
  Annahme (Beispielfall `auto_invoice`), sagt der Hinweis wie bisher, dass sie unter „Računi“ liegt.
- **Beispieldaten:** Kunde A (K-9001) hat Z-1004 (gesendet), Z-1003 (Angebot P-2026-0012 liegt vor), Z-1005 (angenommen, Angebot
  P-2026-0011, Rechnung steht noch aus), Z-1002 (angenommen, Angebot P-2026-0009, Rechnung 2026-0042), Z-1001 (abgelehnt, mit Antwort);
  Kunde B (K-9002) hat Z-2001; Kunde C hat den Bereich nicht.
- **Zwischenspeicher:** Anfragen 1 Minute; nach Anlegen, Zurückziehen und Annehmen sind alle Einträge des Benutzers verworfen. Neu: Im
  Beispielmodus gilt der Zwischenspeicher nur, solange `.data/mock.json` unverändert ist – so wirken `mock:offer`, `mock:issue` und
  `mock:reply` im laufenden Server ohne Wartezeit (`src/server/cc/cache.ts`, Angabe `revision`).

**Entscheidungen, wo die Vorgabe offen war**
- Die Vorgabe heißt **Fassung 5**: „Fassung 4“ gab es schon (15.11.2026 mittags, Abschnitt 13), und das Control Center hat darauf
  unter diesem Namen geantwortet.
- Fremde oder unbekannte Datei bei `POST /requests`: `404` (wie bestellt) – beim Chat nimmt das Control Center `400`. Steht als Frage
  in der Vorgabe.
- `features.offers` ist im Beispielmodus an, sobald ein Kunde ein Angebot hat (auch Kunde B nach `mock:offer`); in der Vorgabe steht,
  dass das Control Center es genauso halten muss, sonst lässt sich das Angebot nicht annehmen.
- Ein abgelaufenes Angebot (gültig bis vorbei) zählt im Beispielmodus als `expired`, die Anfrage dazu als `declined`.
- Bestehender Test angepasst: `tests/unit/mock-data.test.ts` erwartete genau ein Angebot bei Kunde A; durch die Beispiele „angenommen“
  sind es drei (ein offenes, zwei angenommene – eines ohne, eines mit Rechnung). `tests/unit/write-routes.test.ts` prüft jetzt auch
  die neuen Adressen.
- `NoticeArea` hat eine neue, freiwillige Angabe `before`: Das Formular steht über dem Hinweis, der Hinweis direkt über der Liste.

**Offen**
- Control Center: Abschnitte 6 (Angebote, mit `requestId`/`invoiceNumber`, Rechnung erst nach „Račun potvrdi“) und 14 (Zahtjevi) bauen.
- `portalV1`: `getOffers`, `getOfferPdf`, `acceptOffer` melden weiter „noch nicht verfügbar“ (ein bestehender Test hält das fest).
  Sobald das Control Center Angebote liefert, dort die Adressen eintragen – das Schema `offersSchema` liegt bereit. Ohne Angebote
  zeigt die Karte einer Anfrage im Stand `offered` nur den Verweis auf „Ponude i računi“.
- Leo: Ob die so erzeugten Rechnungen in Montenegro fiskalisiert sein müssen, klärt er mit seinem Buchhalter.
- Ausgerollt (24.11.2026) ist der Stand mit „Rechnung sofort“; die Änderung vom 24.11. ist noch nicht ausgerollt. Nicht gegen das
  echte Control Center gelaufen.

## Prijave grešaka (in Arbeit)

**Stand 23.11.2026: im Panel gebaut gegen Beispieldaten · im Control Center offen · nicht ausgerollt.**

Leos Wunsch vom 23.11.2026 (Erweiterung): Der Kunde meldet im Panel Fehler; jede Meldung hat einen Stand (Prijavljeno → U radu →
Riješeno bzw. „Nije greška“), bei „behoben“ oder „kein Fehler“ kann er mit „Još ne radi“ wieder öffnen. **Kein Angebot, keine
Rechnung**, und das Panel sagt nichts zu Kosten. Vorgabe fürs Control Center: `docs/VORGABE-CONTROL-CENTER.md`, Abschnitt 15.
Im Live-Panel ändert sich nichts, solange `/me` kein `features.issues` liefert.

- [x] Typen, Schemas, Datenschicht (mock + portalV1), Zwischenspeicher, Tests dazu (`tests/unit/issues-data.test.ts`)
- [x] Route-Handler (`/api/issues`, `/api/issues/<id>/reopen`), Tests `tests/unit/write-issues-api.test.ts`
- [x] Seite `/greske` mit Formular und Liste; Navigation; Texte me/en/de (`src/messages/<sprache>.issues.json`), Tests `tests/unit/issues-texts.test.ts`
- [x] Skript `npm run mock:issue` (Leos Seite: Stand setzen, auf Wunsch mit Antwort)
- [x] HTTP-Tests (`tests/http/portal.test.ts`): melden, 400, 404 (Kunde A ↔ B), 401, 403, wieder öffnen (200, sonst 409)
- [x] Doku: Vorgabe Fassung 5 (Abschnitt 15), `PANEL-DATENMODELL.md`, `PLAN.md` (Etappe 8), README

**Was gebaut ist**
- **Seite `/greske`** („Prijava greške“, Navigation mit Schraubenschlüssel, nur mit `features.issues`; Handy-Leiste: Rang direkt nach
  „Dodaci“): Formular mit Projektwahl, kurzem Titel (3–120), Beschreibung (10–4000, Hilfetext „Šta se dešava, a šta si očekivao?“),
  „Gdje se dešava?“ (freiwillig, bis 300), Dringlichkeit als drei Optionen (Blokira rad · Smeta · Sitnica; „Smeta“ ist vorgewählt),
  bis zu 10 Screenshots, „Pošalji prijavu“ (doppelklick-sicher). Darunter „Tvoje prijave“: Titel, Projekt, Datum, Dringlichkeit,
  Text, Ort, Anhänge, Stand in drei Schritten bzw. „Nije greška“ mit Antwort, letzte Änderung; bei „Riješeno“ und „Nije greška“ der
  Knopf „Još ne radi“ (Fenster mit Pflicht-Kommentar, 5–1000 Zeichen).
- **Beispieldaten:** Kunde A hat G-1004 (gemeldet), G-1003 (in Arbeit), G-1002 (behoben), G-1001 (kein Fehler); Kunde B hat G-2001;
  Kunde C hat den Bereich nicht.
- Gemeinsame Bausteine mit „Dodaci“: `FormBits.tsx` (Projektwahl, Anhänge, Fehlerzeile) und `StepTrack.tsx` (Schritte).

**Entscheidungen, wo die Vorgabe offen war**
- Der Kommentar bei „Još ne radi“ geht an ApexStack und steht nicht wieder im Panel (der Typ hat kein Feld dafür). Beim erneuten
  Öffnen sind `reply` und `resolvedAt` leer – die alte Antwort galt dem alten Stand. Steht so in der Vorgabe.
- Reihenfolge der Liste: offene zuerst, darin jeweils die neueste Meldung (nach `createdAt`) oben.
- Reihenfolge der Prüfung bei „Još ne radi“: erst der Kommentar (400), dann der Stand (409).
- Startseite, „Čeka na tebe“: nichts hinzugefügt – eine Fehlermeldung wartet auf ApexStack. `overview.issues` wird nur durchgereicht.

**Offen**
- Control Center: Abschnitt 15 (Greške) bauen. Nicht ausgerollt, nicht gegen das echte Control Center gelaufen.

## Geprüft am 23./24.11.2026 („Dodaci“ und „Prijava greške“)

| Was | Ergebnis |
|---|---|
| `npm run typecheck` | ohne Fehler |
| `npm test` | 483 Tests grün (36 Dateien): 465 Einheiten + 18 HTTP gegen einen eigenen Entwicklungsserver. Davor waren es 375 (361 + 14); neu sind 104 Einheiten-Tests in 6 Dateien und 4 HTTP-Tests |
| `PORTAL_DIST_DIR=.next-build npm run build` | ohne Fehler; neu in der Liste der Routen: `/dodaci`, `/greske`, `/api/requests`, `/api/requests/[id]/withdraw`, `/api/issues`, `/api/issues/[id]/reopen` |
| `npm run test:http:prod` | 18 Tests grün gegen den gebauten Server (strenge CSP, Rechtetrennung, Herkunft, keine Schlüssel/Token in Antworten) |
| Im Browser am Beispielserver (Port 3055, eigene Datenbank und Beispieldaten im Zwischenordner, danach beendet) | `/dodaci` und `/greske` bei 360/390 px und 1280 px, me und de: kein seitliches Überstehen; Anfrage anlegen (dreifacher Klick = ein Aufruf), Pflicht-Beschreibung, Anhang hoch- und in die Anfrage, falscher Dateityp, Projektwechsel (Katalog App/Website), `mock:offer` → Angebot ohne Wartezeit sichtbar → annehmen → Hinweis mit Rechnungsnummer, „Račun (PDF)“; zurückziehen; Fehler melden, `mock:issue resolved` → „Još ne radi“ mit Pflicht-Kommentar → wieder „Prijavljeno“; Startseite unverändert |

Nicht geprüft: Safari/WebKit (nur die eingebaute Chromium-Ansicht), die Playwright-Läufe in `tests/browser/` (nicht gestartet; `mitmachen.py`
kennt die neuen Bereiche noch nicht), Vorleseprogramme, der Lauf gegen das echte Control Center.

## Schnellknöpfe und Startbildschirm-Symbol (24.11.2026, Leos Wunsch: Panel statt WhatsApp)

- Startseite: Zeile mit bis zu drei Knöpfen direkt unter der Ampel – „Nova izmjena“ (`/dodaci`, nur mit `features.requests`),
  „Prijavi grešku“ (`/greske`, nur mit `features.issues`), „Napiši poruku“ (`/poruke`, nur mit `features.chat`).
  Texte: `overview.quick.*` in `{me,en,de}.read.json`. Code: `OverviewView.tsx`.
- Als App auf dem Startbildschirm: `src/app/manifest.ts` (Name „ApexStack – Zona za klijente“, `display: standalone`),
  Symbole `public/app-icon-192.png`, `public/app-icon-512.png` (auch maskable) und `src/app/apple-icon.png` (iPhone),
  `appleWebApp` im Layout. Die Middleware lässt diese festen Dateien aus. Keine Push-Mitteilungen ans Handy des Kunden
  (weiterhin E-Mail vom Control Center).
- Geprüft: typecheck, 483 Tests, Build; WebKit und Chromium bei 360/390/768/1280 px auf `/`, `/dodaci`, `/greske`,
  `/ponude-i-racuni` – kein seitlicher Überstand, keine Fehler in der Konsole. Manifest und Symbole liefern 200.
- Nicht ausgerollt. Solange das Control Center `features.requests`/`features.issues` nicht meldet, bleiben beide Bereiche
  und ihre Knöpfe live unsichtbar; „Napiši poruku“ und das Startbildschirm-Symbol wären nach dem Ausrollen sofort da.

## Ticket-Brücke für Claude (24.11.2026, Leos Wunsch)

- Vorgabe ans Control Center: `VORGABE-CONTROL-CENTER.md` Fassung 6, Abschnitt 16 (eigener Schlüssel nur für Tickets, lesen,
  Stand von Fehlermeldungen setzen, Antwort, interne Notiz). Im Control Center offen.
- Auf Claudes Seite noch nichts gebaut: Der Befehl „Ticket“ (Schlüssel aus dem Schlüsselbund `apex-cc-agent`, Zuordnung
  Projekt → Ordner auf dem Mac) entsteht, sobald das Control Center den Zugang liefert.

## Ausgerollt am 24.11.2026 (Leos OK)

- Stand mit „Dodaci“, „Prijava greške“, Schnellknöpfen und Manifest per `deploy/deploy.sh` auf dem Root-Server.
  Rückweg: Image `apex-portal:vor-dodaci-20261124` (Stand vom 15./16.11.) liegt auf dem Server
  (`docker tag apex-portal:vor-dodaci-20261124 apex-portal:latest && cd /opt/apex-portal/deploy && docker compose up -d`).
- Live geprüft ohne Anmeldung: `/prijava`, `/manifest.webmanifest`, Symbole, `/api/health` → 200; `/dodaci`, `/greske` leiten
  zur Anmeldung; Container „healthy“, keine Fehler im Protokoll. Angemeldete Ansicht gegen das echte Control Center nicht
  geprüft (kein Testkonto) – Leo schaut selbst.
- „Dodaci“ und „Prijava greške“ bleiben unsichtbar, bis das Control Center `features.requests` / `features.issues` meldet.

## Rechnung erst nach Leos Bestätigung (24.11.2026, Leos Entscheidung)

Ersetzt „Rechnung sofort bei Annahme“ vom 23.11.2026. **Im Panel gebaut und getestet, nicht ausgerollt** – auf dem Server
läuft noch der Stand mit „sofort“ (siehe „Ausgerollt am 24.11.2026“). Die Texte sieht live niemand, solange das Control Center
`features.requests` nicht meldet.

**Ablauf jetzt**
1. Der Kunde nimmt das Angebot an → Angebot und Anfrage stehen auf `accepted`, `invoiceNumber` ist `null`. Push an Leo
   („ponuda prihvaćena – potvrdi račun“).
2. Leo bestätigt in der App („Račun potvrdi“) → das Control Center erstellt die Rechnung, setzt `invoiceNumber` an Angebot und
   Anfrage; sie steht in `GET /invoices`. Der Kunde bekommt E-Mail/Push „račun je spreman“.
3. Liefert das Control Center die `invoiceNumber` doch schon bei der Annahme (spätere Einstellung „automatisch“), versteht das
   Panel das weiter (Beispielfall `APEX_CC_MOCK_CASE=auto_invoice`).

**Im Panel geändert**
- Hinweis nach der Annahme ohne Rechnung: „Ponuda {number} je prihvaćena. Račun stiže u tvoj profil čim ga potvrdimo. Hvala!“
  (`billing.offer.done` in me/en/de); mit Rechnungsnummer bleibt der bisherige Text (`doneInvoice`).
- `/dodaci`: Einleitung („…kad je prihvatiš, račun ti stiže u profil“); Anfrage im Stand `accepted` ohne Rechnung: Schritte 1–3
  erledigt, „Račun“ offen, Text „Ponuda je prihvaćena. Račun stiže čim ga potvrdimo; naći ćeš ga pod Ponude i računi.“ Mit Rechnung
  wie bisher „Račun (PDF)“. Keine Aussage, wie lange die Bestätigung dauert (per Test abgesichert).
- Schritte: `src/components/panel/write/steps.ts` (Regel), `addons/request-step.ts` (Anfragen), `StepTrack.tsx` mit der Angabe
  `waiting` (der Schritt steht noch aus).
- Beispieldaten: Annehmen erzeugt keine Rechnung mehr. Leos Bestätigung spielt `npm run mock:offer -- <kennung> --invoice`
  (Funktion `confirmMockInvoice`; nur wenn die Anfrage `accepted` ist und noch keine Rechnung hat – sonst eine verständliche
  Meldung). Neues Beispiel bei Kunde A: Z-1005 (angenommen, Angebot P-2026-0011, Rechnung steht noch aus); Z-1002 mit Rechnung bleibt.
- Vorgabe: Fassung 7 (Kopf, Abschnitt 6 Ergänzung, Abschnitt 14: Ablauf, Typ-Kommentare, Übergänge, „Im Control Center“, „Zum
  Testen“). Abschnitt 16 unverändert. `PANEL-DATENMODELL.md`, `PLAN.md`, README nachgezogen.

**Geprüft**

| Was | Ergebnis |
|---|---|
| `npm run typecheck` | ohne Fehler |
| `npm test` | 491 Tests grün (36 Dateien): 473 Einheiten + 18 HTTP gegen einen eigenen Entwicklungsserver (vorher 483; 8 neue Einheiten-Tests, der HTTP-Test zur Annahme ist umgeschrieben) |
| `PORTAL_DIST_DIR=.next-build npm run build` | ohne Fehler |
| Im Browser am Beispielserver (Port 3055, eigene Daten im Zwischenordner, danach beendet), 390 px | Karte „angenommen, Rechnung steht aus“ (drei Haken, „Račun“ offen, Text mit Verweis), Annahme → Hinweis „Račun stiže u tvoj profil čim ga potvrdimo“, nach `mock:offer --invoice` und Neuladen: vier Haken, „Račun (PDF)“, Rechnung unter „Ponude i računi“; kein seitliches Überstehen |

Nicht geprüft: Safari/WebKit (nur die eingebaute Chromium-Ansicht), Bildschirmbreite und die Sprachen en/de im Browser nach dieser
Änderung (dort nur über die Tests der Texte), der gebaute Server (`test:http:prod`), die Playwright-Läufe in `tests/browser/`, der Lauf
gegen das echte Control Center.

## Ausgerollt am 24.11.2026 ~07:15 (Leos „Ausrollen“): Rechnung erst nach Leos Bestätigung

- Stand mit Fassung 7 der Vorgabe per `deploy/deploy.sh` live. Rückweg-Images auf dem Server:
  `apex-portal:vor-rechnung-ok-20261124` (Stand mit „Rechnung sofort“) und `apex-portal:vor-dodaci-20261124` (Stand vom 15./16.11.).
- Live ohne Anmeldung geprüft: `/prijava`, Manifest, Symbol, `/api/health` → 200; `/dodaci`, `/greske` leiten zur Anmeldung;
  Container „healthy“. Angemeldete Ansicht gegen das echte Control Center nicht geprüft (kein Konto).

## Gebaut am 24.11.2026 mittags, NICHT ausgerollt: kostenlos („Poklon“ und „Besplatno prihvati“)

Anlass: Leo hat im Control Center auf die Test-Anfrage Z-2026-0004 mit „Ok“ geantwortet, sie steht auf „Abgelehnt“; er will sie als
„angenommen, umsonst“. Im Control Center gibt es bisher nur „Ponudu pošalji“ (auch als Geschenk) oder „Odbij“.

- **Panel zeigt Geschenk-Angebote** (vom Control Center gebaut, Abschnitt 0f der Schnittstelle; dort stand „Anzeige im Panel fehlt
  noch“): `PortalOffer.gift`/`valueCents`, `PortalRequest.gift`. Unter „Dodaci“ und „Ponude i računi“: Abzeichen „Poklon“, Wert
  durchgestrichen, „Besplatno“, Knopf „Prihvati poklon“ mit eigener Rückfrage, drei Schritte „Poslato → Poklon → Prihvaćeno“,
  nach der Annahme „…bez naknade – račun ne stiže“.
- **Ohne Angebot kostenlos angenommen** (`accepted` + `gift` + `offerNumber: null`): Abzeichen „Besplatno“, zwei Schritte
  „Poslato → Prihvaćeno“, Text „…nema ponude ni računa“. Das Control Center kann das noch nicht – Wunsch steht in der Vorgabe,
  Fassung 8, Abschnitt 14.8 b (mit der Bitte, Z-2026-0004 umzustellen).
- **Kennung `ref`** steht in der Karte der Anfrage hinter dem Projekt (z. B. „WEB-SAJT · Z-2026-0004“). `work` zeigt das Panel
  noch nicht.
- Dateien: `src/server/cc/{types,schemas}.ts`, `addons/{request-step.ts,RequestSteps.tsx}`, `(panel)/dodaci/page.tsx`,
  `(panel)/ponude-i-racuni/page.tsx`, `billing/AcceptOffer.tsx`, Texte `{me,en,de}.{addons,write}.json`, Beispieldaten
  (`mock/{sample,store,adapter}.ts`: Z-1006 angenommenes Geschenk P-2026-0013, Z-1007 kostenlos ohne Angebot),
  `scripts/mock-offer.ts` (`--gift [wert]`, `--free ["antwort"]`).
- Alles Neue ist optional: Fehlen die Felder (heutiges Live-Control-Center), verhält sich das Panel wie bisher.

**Geprüft**

| Was | Ergebnis |
|---|---|
| `npm run typecheck` | ohne Fehler |
| `npm test` | 497 Tests grün (36 Dateien; 6 neue Einheiten-Tests, 5 angepasst) |
| `npm run build` | ohne Fehler |
| WebKit und Chromium, 360/390/768/1280 px, `/dodaci`, `/ponude-i-racuni`, Startseite (Beispielserver Port 3020) | kein seitliches Überstehen, keine Fehler in der Konsole; Karten „Geschenk wartet“, „Geschenk angenommen“, „kostenlos ohne Angebot“ angesehen |
| Ablauf „Prihvati poklon“ (Chromium, 390 px) | Rückfrage ohne Betrag, nach der Annahme drei Haken, Hinweis „Poklon iz ponude … je prihvaćen. Krećemo s radom.“ |

Nicht geprüft: en/de im Browser (nur über die Tests der Texte), der Lauf gegen das echte Control Center (dort ist „Poklon“ laut
Schnittstelle gebaut, aber noch nicht auf dem Server).


## 24.11.2026 ~13:05: Test-Konten entfernt (Leos Wunsch „entferne die Test Konten“)

- **Live-Panel:** Konto „Panel Test“ des internen Prüf-Kunden K-PRUEF („Panel-Prüfung (intern)“, angelegt 15.11., zuletzt benutzt
  15.11.) samt 6 Sitzungen entfernt; Eintrag im Protokoll (`audit`, `user.removed`). Vorher gesichert:
  `/var/backups/apex-portal/vor-testkonto-entfernt-20261124.db.gz` (wird nicht automatisch gelöscht). Es bleiben zwei Konten, beide
  beim Kunden K-0001: „Leo“ und „Miloš Đurišić“ – nicht angefasst. Danach: `/prijava` und `/api/health` 200, Container „healthy“.
- **Lokal (Beispielmodus):** `npm run mock:reset -- --all` – 161 Beispiel-Benutzer und 170 Einladungen aus Tests weg; der alte Stand
  liegt in `.data/_aussortiert/testkonten-2026-11-24/` (ohne den Test-Postausgang, der ist geleert).
- **Nicht von hier aus:** die Testkunden im Control Center („Test d.o.o.“, ggf. „Panel-Prüfung (intern)“) – das macht die
  Control-Center-Sitzung; Text dafür hat Leo im Chat bekommen.

## Gebaut am 24.11.2026 ~13:30, NICHT ausgerollt: Arbeitsstand „U radu“ / „Završeno“

Anlass: Leo hat im Control Center Miloš' Anfrage „Uređivač“ (Go4Y) auf „in Arbeit“ gesetzt; im Live-Panel stand weiter nur
„Prihvaćeno“. Das Control Center liefert dafür `work` (`open` · `in_progress` · `done`), das Panel hat das Feld bisher verworfen.

- `PortalRequest.work` (Schema nachsichtig: fehlt der Wert oder ist er unbekannt, gilt `null`), Regel `workState()` in
  `addons/request-step.ts`, Anzeige `addons/WorkState.tsx` + `WorkState.module.css`: Abzeichen „U radu“ (pulsierender Punkt) bzw.
  „Završeno“ (Haken) statt „Prihvaćeno“, dazu ein Feld unter den Schritten – „Radimo na ovome“ mit pulsierendem Punkt und laufendem
  Balken bzw. „Završeno“ mit Haken. Mit „Bewegung reduzieren“ steht alles still.
- Texte me/en/de unter `addons.list.work`. Kein Versprechen „wir melden uns“, weil das Control Center bei „fertig“ keine E-Mail schickt.
- Beispieldaten: Z-1005 in Arbeit, Z-1002 fertig; `npm run mock:offer -- <kennung> --work <open|in_progress|done>`.
- Vorgabe Fassung 9 (Abschnitt 14.8 c).

**Geprüft:** `npm run typecheck` ohne Fehler · `npm test` 500 Tests grün · `PORTAL_DIST_DIR=.next-build npm run build` ohne Fehler ·
WebKit und Chromium bei 360/390/768/1280 px ohne seitliches Überstehen und ohne Konsolenfehler; Animationen laufen (gemessen),
mit reduzierter Bewegung keine. Bilder und Video: `.data/screenshots/arbeitsstand-2026-11-24/`.
Nicht geprüft: gegen das echte Control Center (ob `work` dort genau so ankommt, zeigt sich erst live), en/de im Browser.

**Nachtrag 24.11.2026 ~13:45 (Leo: „Wenn es fertig ist, soll es auf fertig springen, da es ja umsonst ist“):** Bei kostenlosen
Anfragen (`gift`) ist die Arbeit jetzt der letzte Schritt der Leiste statt „Račun“: „Poslato → Poklon → Prihvaćeno → U radu“, mit
`done` alle Haken und „Završeno“ (`request-step.ts`, fünfter Wert `work`). Bezahlte Anfragen unverändert. Beispiele: Z-1006
(Geschenk) in Arbeit, Z-1007 (kostenlos ohne Angebot) fertig. Geprüft: 502 Tests grün, Build ohne Fehler, WebKit und Chromium bei
360/390/768/1280 px ohne Überstehen und ohne überlappende Schritt-Beschriftungen; Umstellen auf „fertig“ per
`mock:offer -- Z-1006 --work done` → nach dem Neuladen vier Haken. Nicht ausgerollt.


## Ausgerollt am 24.11.2026 ~13:50 (Leos „Ja“): „Poklon / kostenlos“, Kennung `ref`, Arbeitsstand „U radu“ / „Završeno“

- Stand mit Fassung 9 der Vorgabe per `deploy/deploy.sh` live. Rückweg-Image auf dem Server: `apex-portal:vor-arbeitsstand-20261124`
  (Stand von 07:15, „Rechnung erst nach Leos Bestätigung“); dazu weiter `vor-rechnung-ok-20261124` und `vor-dodaci-20261124`.
- Live ohne Anmeldung geprüft: `/prijava`, Manifest, Symbol, `/api/health` → 200; `/dodaci`, `/greske`, `/ponude-i-racuni` leiten zur
  Anmeldung; Container „healthy“; 0 Fehlerzeilen im Protokoll; die neue Anzeige (Animation, Text „Radimo na ovome“) steckt im
  ausgelieferten Stand.
- Nicht geprüft: die angemeldete Ansicht gegen das echte Control Center (kein Konto) – Leo schaut bei Miloš' Anfrage „Uređivač“ nach.

## Gebaut am 24.11.2026 abends, NICHT ausgerollt: Text zum Angebot („Šta radimo“)

Anlass: Leo fragt, ob Miloš im Panel auch den Text zum Angebot sieht – nein, bisher nur Titel, Betrag, „gültig bis“ und das PDF.
Leo: „dann können wir den Preis begründen mit einem großen Text“.

- `PortalOffer.description` (optional; fehlt = kein Text). Anzeige `billing/OfferText.tsx` (Regeln in `billing/offer-text.ts`):
  Feld „Šta radimo“ über dem Betrag, in der Karte der Anfrage unter „Dodaci“ und unter „Ponude i računi“. Offenes Angebot: Text
  ganz; beantwortetes Angebot: langer Text (über 420 Zeichen oder über 7 Zeilen) zuerst sechs Zeilen, Knopf „Prikaži sve“ /
  „Prikaži manje“. Reiner Text mit Zeilenumbrüchen.
- Beispieldaten: P-2026-0012 mit langem Text, P-2026-0011 mit kurzem, P-2026-0009 ohne;
  `npm run mock:offer -- <kennung> <cent> --text "…"`.
- **Das Control Center liefert das Feld noch nicht** und hat im Eingang kein Textfeld dafür – Vorgabe Fassung 10 (Abschnitt 6
  Ergänzung, 14.5). Bis dahin zeigt das Panel nichts Neues.

**Geprüft:** `npm run typecheck` ohne Fehler · `npm test` 504 Tests grün · Build ohne Fehler · WebKit und Chromium bei
360/390/768/1280 px ohne seitliches Überstehen, ohne Konsolenfehler; Auf- und Zuklappen (Chromium). Bild:
`.data/screenshots/angebotstext-2026-11-24/`. Nicht geprüft: en/de im Browser, das echte Control Center.


## Gebaut am 07.12.2026 abends, NICHT ausgerollt: „E-pošta“ (Kunden-E-Mail im Panel)

Anlass: Leo will, dass Kunden ihre E-Mails (Postfächer auf ihrer Domain bei mc-host24) direkt im Programm lesen und schreiben.
Gegenstück im Control Center: Schnittstelle Abschnitt 3d (`/api/portal/v1/mail/…`) und `features.mail` in `/me`
(PR „Kunden-E-Mail im Portal + ApexStackStudio-Design“ im Repo apexstackstudio-control-center). Leo trägt die Postfächer
samt Passwort im Control Center beim Kunden unter „E-Mail“ ein; das Panel sieht nie Server, Anmeldename oder Passwort.

- Bereich `/e-posta` (Navigation „E-pošta“ / „Email“ / „E-Mail“, nur mit `features.mail`). Ordner, Liste (neueste zuerst,
  50 je Seite, „Učitaj još“), Suche, Lesen, Antworten / Allen antworten / Weiterleiten, Neue Nachricht mit Anhängen (bis 20,
  zusammen 25 MB), Markieren, Als ungelesen, In den Papierkorb, Verschieben. Mehrere Postfächer: Auswahl oben.
  Bildschirm ab 1280 px drei Spalten, ab 1024 px zwei (Ordner als Leiste), Handy eine.
- Inhalt einer Mail in einem eigenen Rahmen `/okvir/posta/<postfach>/<uid>`: eigene CSP (`default-src 'none'`, keine Skripte,
  Sandbox ohne `allow-scripts`, nur auf eigenen Seiten einbettbar). Externe Bilder gesperrt bis „Prikaži slike“.
  Dafür: Seiten-CSP `frame-src 'self'`, `X-Frame-Options` für `/okvir/` SAMEORIGIN (sonst weiter DENY), Middleware lässt
  `/okvir/` aus.
- Route-Handler `/api/mail/<postfach>/{folders,messages,messages/<uid>,messages/<uid>/attachments/<nr>,flags,move,send}`.
  Anhänge immer als Download. Mailserver nicht erreichbar → 502 `mail_unavailable` mit eigener Meldung.
- Beispieldaten: „test“ zwei Postfächer, „dritter“ eines, „zweiter“ keines (Bereich aus). Fall `APEX_CC_MOCK_CASE=mail_down`.
  Die Beispiel-Mails liegen nur im Arbeitsspeicher (Neustart = Anfangsstand).
- `.gitignore`: `logs/`, `outbox/`, `mail/` gelten jetzt nur im Hauptordner (vorher fiel `src/components/panel/mail/` darunter).

**Geprüft:** `npx tsc --noEmit` ohne Fehler · Unit 510 Tests grün (23 neu: `mail-api`, `mail-cc`) · HTTP 18 grün · Build ohne
Fehler · Chromium gegen den gebauten Server (strenge CSP): Lesen, Bilder-Sperre, Antworten, Senden, 1440/1180 px und iPhone 15,
keine Konsolenfehler. **Nicht geprüft:** gegen das echte Control Center und einen echten Mailserver; en/de im Browser.

## Gebaut am 07.12.2026 spät, NICHT ausgerollt: Desktop-Programm Windows/macOS (`desktop/`)

Leo will ein Programm für Windows und Mac, das er an Kunden schickt. `desktop/` (Tauri 2) öffnet
`https://portal.apexstackstudio.com` in einem eigenen Fenster; Bau über GitHub Actions „Desktop-Programm“ (`.exe`, `.dmg`).
Sicherheit: die Seite hat keine App-Rechte; fremde Adressen und neue Fenster → Standard-Browser; Downloads → „Downloads“.
**Geprüft:** `cargo check` und `tauri build --no-bundle` unter Linux, Start unter Xvfb gegen den gebauten Server (Anmeldeseite
erscheint). **Nicht geprüft:** Bau und Start unter Windows/macOS (läuft erst über den Workflow), Signatur fehlt (siehe
`desktop/README.md`). Voraussetzung: das Panel läuft unter portal.apexstackstudio.com.
