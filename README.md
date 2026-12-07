# Zona za klijente – Kundenpanel von ApexStackStudio

Das Kundenpanel für `portal.apexstackstudio.com`: Kunden melden sich mit E-Mail und Passwort an und sehen ihre
Projekte. Alle Fachdaten kommen aus dem **Control Center**; das Panel selbst speichert nur Konten, Sitzungen und
ein Protokoll.

Stand: **Etappen 1–3 gebaut und geprüft** (Beispielmodus) – Anmeldung, Registrierung über Einladung, Passwort
zurücksetzen, drei Sprachen, alle Bereiche zum Lesen (Pregled, Projekat, Posjete, Dostupnost, Domeni i održavanje,
Izvještaji) und zum Mitmachen (Poruke, Fajlovi, Ponude i računi, Odobrenja, Podešavanja). Was fertig und was offen ist:
[`docs/STATUS.md`](docs/STATUS.md). Plan und Schnittstelle: [`docs/`](docs/).

## Starten

Voraussetzung: Node 22.12 oder neuer (entwickelt mit Node 26), npm.

```bash
npm install
npm run setup          # legt .env.local an (Beispielmodus) und erzeugt APEX_CC_KEY_SECRET – der Wert wird nicht angezeigt
npm run dev            # http://localhost:3020
```

Ein Konto gibt es nur über eine Einladung. Im Beispielmodus erzeugt ein Befehl den Link:

```bash
npm run mock:invite -- --customer test       # „Test d.o.o.“, Sprache me, alle Bereiche
npm run mock:invite -- --customer zweiter    # „Drugi Primjer d.o.o.“, Sprache de, weniger Bereiche
npm run mock:invite -- --customer test --email ana@example.com --name "Ana Test"
npm run mock:invite -- --customer test --expired     # abgelaufene Einladung (Fehlerseite ansehen)
```

Eine Antwort von „Leo“ in den Chat eines Beispielkunden einspielen (erscheint bei offenem Chat nach höchstens 5 s,
sonst zählt die Ungelesen-Marke in der Navigation hoch):

```bash
npm run mock:reply -- --customer test "Zdravo! Stiže odgovor."
npm run mock:reply -- --customer test --count 60     # viele Antworten (zum Ausprobieren von „ältere laden“)
```

„Dodaci“ und „Prijava greške“ durchspielen – Leos Seite spielt je ein Befehl (der laufende Server zeigt die Änderung beim
nächsten Laden der Seite, ohne Wartezeit):

```bash
npm run mock:offer                               # alle Anfragen mit Kennung und Stand
npm run mock:offer -- Z-9001 12000               # Angebot über 120,00 EUR zur Anfrage Z-9001 (Betrag in Cent, nur im Stand „sent“)
npm run mock:offer -- Z-9001 12000 "Dodatni jezik: engleski"     # mit eigenem Titel
npm run mock:offer -- Z-9001 --invoice           # nach der Annahme durch den Kunden: Rechnung bestätigen („Račun potvrdi“)
npm run mock:offer -- Z-9001 --decline "Kratko objašnjenje."     # statt Angebot: ablehnen, mit Antwort
npm run mock:issue                               # alle Fehlermeldungen mit Kennung und Stand
npm run mock:issue -- G-9001 in_progress         # Stand setzen: in_progress, resolved oder rejected …
npm run mock:issue -- G-9001 resolved "Popravljeno."             # … auf Wunsch mit kurzer Antwort
```

Ablauf „Dodaci“: unter `/dodaci` im Katalog wählen und absenden → `npm run mock:offer -- <kennung> <cent>` → Seite neu laden,
in der Karte der Anfrage „Prihvati ponudu“ (die Anfrage steht auf „angenommen“, noch ohne Rechnung) →
`npm run mock:offer -- <kennung> --invoice` (Leo bestätigt die Rechnung) → Seite neu laden: „Račun (PDF)“ in der Karte, die
Rechnung liegt unter `/ponude-i-racuni`. Die Kennung einer neuen Anfrage zeigt `npm run mock:offer` ohne Angaben.

Den ausgegebenen Link im Browser öffnen, Passwort wählen – fertig. „Passwort vergessen“ schreibt die Mail im
Beispielmodus nach `.data/outbox/` (`.eml` zum Lesen, `.html` zum Ansehen); es wird nichts verschickt.

Zurücksetzen:

```bash
npm run mock:reset             # Beispieldaten auf Anfang (Einladungen, Chat, Dateien …)
npm run mock:reset -- --all    # dazu Datenbank des Panels und Postausgang löschen; danach den Server neu starten
```

Hinweis für die Entwicklung: Nach Änderungen in `src/server/cc/` den Entwicklungsserver neu starten. Die Datenschicht
wird einmal je Prozess angelegt (damit Seiten, Formulare und API denselben Zwischenspeicher sehen) und übersteht
deshalb das automatische Neuladen.

## Seiten

Adressen sind in allen Sprachen gleich; die Sprache kommt aus dem Benutzerprofil bzw. einem Cookie
(`me` Montenegrinisch – Vorgabe, `en`, `de`).

| Adresse | Inhalt |
|---|---|
| `/prijava` | Anmeldung |
| `/registracija?t=<token>` | Registrierung über den Einladungslink |
| `/lozinka/zaboravljena`, `/lozinka/nova?t=<token>` | Passwort zurücksetzen |
| `/` | Pregled: Begrüßung, Ampel, „Čeka na tebe“, Kennzahlen, Projekte, Rechnungen und Termine |
| `/projekti/<id>?dana=7\|30\|90` | Projekt: Stand, nächster Schritt, Website- bzw. App-Zahlen, Zahlen aus dem Geschäft |
| `/posjete?dana=7\|30\|90\|180&sajt=<id>` | Besuche: Verlauf, heute, Details der letzten 7 Tage |
| `/dostupnost?dana=7\|30\|90` | Erreichbarkeit: Tagesbalken, Ausfälle mit Beginn und Dauer |
| `/domeni` | Domains, SSL, Wartungen |
| `/izvjestaji?mjesec=JJJJ-MM` | Monatsbericht zum Lesen und als PDF |
| `/poruke` | Chat mit ApexStack (Anhänge, ältere laden, alle 5 s neu, gelesen) |
| `/fajlovi` | Dateien hochladen und herunterladen |
| `/dodaci` | Zusätze und Änderungen anfragen: Katalog mit Bildern (ohne Preise), Text, eigene Bilder; eigene Anfragen mit Stand, Angebot annehmen, zurückziehen |
| `/greske` | Fehler melden (Titel, Beschreibung, wo, Dringlichkeit, Screenshots); eigene Meldungen mit Stand, „Još ne radi“ |
| `/ponude-i-racuni` | Angebote (PDF, annehmen), Rechnungen (PDF) |
| `/odobrenja` | Entwürfe freigeben oder Änderungen wünschen |
| `/podesavanja` | Konto, Sprache, E-Mail-Mitteilungen, Passwort ändern, (überall) abmelden |
| `/api/health` | Lebenszeichen (ohne Anmeldung) |
| `/api/me` | wer angemeldet ist, welche Bereiche es gibt |
| `POST /api/session/logout` | abmelden |
| `/api/chat/{messages,updates,unread,read}` | Chat (lesen, senden, Neues, Ungelesen-Zahl, gelesen) |
| `/api/files`, `/api/files/<id>/download` | Datei hochladen (multipart), herunterladen |
| `/api/invoices/<nr>/pdf`, `/api/offers/<nr>/pdf`, `POST /api/offers/<nr>/accept` | Rechnung/Angebot als PDF, Angebot annehmen |
| `POST /api/approvals/<id>/respond` | Freigabe erteilen oder Änderungen wünschen |
| `POST /api/requests`, `POST /api/requests/<id>/withdraw` | Anfrage aus „Dodaci“ anlegen, zurückziehen |
| `POST /api/issues`, `POST /api/issues/<id>/reopen` | Fehler melden, Meldung wieder öffnen („Još ne radi“) |
| `/api/reports/<JJJJ-MM>/pdf?lang=me\|en\|de` | Monatsbericht als PDF |

Welche Bereiche ein Kunde sieht, bestimmen die `features` aus dem Control Center. Einen Bereich, den ein Kunde nicht
hat, gibt es für ihn nicht (404).

## Prüfen

```bash
npx tsc --noEmit        # Typen
npm test                # alle Tests (vitest): Einheiten + HTTP gegen einen eigenen Entwicklungsserver
npm run test:unit       # nur die schnellen Tests
npm run test:http       # nur HTTP (startet selbst einen Server auf einem freien Port, eigene Datenbank)
npm run test:http:prod  # dasselbe gegen den gebauten Server – prüft die strenge Content-Security-Policy
npm run build           # Produktions-Build – schreibt nach .next; läuft daneben `npm run dev`, mit
                        # PORTAL_DIST_DIR=.next-build npm run build einen eigenen Ordner nehmen
```

Die Tests berühren weder `.data/` noch einen laufenden Entwicklungsserver, und es geht nichts nach außen.

Durchlauf im Browser (WebKit und Chromium, Bildschirm und iPhone-Profil, mit Bildschirmfotos). Braucht Python mit
Playwright und einen laufenden Server im Beispielmodus:

```bash
<python mit playwright> -I tests/browser/durchlauf.py --out .data/screenshots     # Anmeldung, Registrierung, Rahmen
<python mit playwright> -I tests/browser/lesen.py --out .data/screenshots/lesen      # Bereiche zum Lesen
<python mit playwright> -I tests/browser/mitmachen.py --out .data/screenshots/mitmachen   # Bereiche zum Mitmachen
```

## Beispielmodus (`APEX_CC_MOCK=1`)

Im Beispielmodus gibt es keine Verbindung zum Control Center. Der Adapter `mock` liefert dieselben Funktionen und
Typen wie der echte – auch für Bereiche, die das Control Center noch nicht gebaut hat (Angebote, Freigaben,
App-Zahlen, Anfragen „Dodaci“, Fehlermeldungen „Prijava greške“). Beispielkunden mit verschiedenen Daten; schreibende
Funktionen (Chat, Dateien, Angebot annehmen, Freigabe, Anfrage, Fehlermeldung) speichern in `.data/mock.json` und
`.data/mock-files/`, getrennt von der Datenbank des Panels. Die Annahme eines Angebots erzeugt im Beispielmodus
noch keine Rechnung: Sie entsteht erst mit `npm run mock:offer -- <kennung> --invoice` (Leos Bestätigung) – so, wie es die
Vorgabe fürs Control Center vorsieht.

Fehlerfälle zum Ausprobieren über `APEX_CC_MOCK_CASE` (mehrere durch Komma getrennt), dann den Server neu starten:

| Wert | Wirkung |
|---|---|
| `unauthorized` (oder `401`) | Control Center lehnt den Schlüssel ab → der Benutzer wird abgemeldet |
| `rate_limited` (`429`), `error` (`500`), `timeout` | vorübergehende Störung → neutrale Meldung, Sitzung bleibt |
| `empty` | leere Listen |
| `visitors_null` | keine Besucherzählung (`null`, nicht 0) |
| `eu_excluded` | Hinweis „ohne Besucher aus der EU“ |
| `site_down` | eine Website nicht erreichbar |
| `system_down` | Technik im Hintergrund (erster Server) gestört |
| `no_store` | Apps ohne Store-Weg, Gruppe und Bewertungen (so liefert das Control Center heute) |
| `auto_invoice` | die Rechnung entsteht schon mit der Annahme eines Angebots (als wäre im Control Center „automatisch“ eingestellt) |
| `no_monitor_kind` | Monitore ohne Projekt und Art (Panel ordnet über Domains zu) |
| `invite_error` | Einladung lässt sich nicht prüfen |
| `mail_failed` (`502`) | Passwort-Mail scheitert (nur mit `MAIL_DRIVER=controlCenter`) |

## Umgebungsvariablen

Vorlage: `.env.example`. Echte Werte stehen nur in `.env.local` (lokal) bzw. auf dem Server in `/etc/apex-portal/env` –
nie im Repository, nie in einem Chat.

| Variable | Bedeutung |
|---|---|
| `PORTAL_ORIGIN` | öffentliche Adresse des Panels (z. B. `https://portal.apexstackstudio.com`). Für Links in E-Mails und die Herkunftsprüfung. |
| `PORTAL_DB_PATH` | SQLite-Datei des Panels, Vorgabe `.data/portal.db` |
| `PORTAL_TRUST_PROXY` | `1` hinter nginx: Adresse des Besuchers aus `X-Real-IP` lesen |
| `APEX_CC_MOCK` | `1` = Beispieldaten |
| `APEX_CC_MOCK_CASE`, `APEX_CC_MOCK_PATH` | Fehlerfälle und Datei der Beispieldaten |
| `APEX_CC_URL` | Kunden-Schnittstelle des Control Centers, z. B. `http://127.0.0.1:4100/api/portal/v1` |
| `APEX_CC_SERVICE_KEY` | Dienstschlüssel `cps_…` – nur für Einladungen und die Passwort-Mail |
| `APEX_CC_KEY_SECRET` | 32 Byte base64 (`openssl rand -base64 32`): verschlüsselt die Kundenschlüssel in der Datenbank. **Immer nötig.** Geht es verloren, sind alle gespeicherten Schlüssel unbrauchbar (Kunden müssten neu eingeladen werden). |
| `MAIL_DRIVER` | `controlCenter` = das Control Center verschickt die Passwort-Mail · `file` = nach `MAIL_OUTBOX_DIR` schreiben. Leer: `file` im Beispielmodus, sonst `controlCenter`. |
| `MAIL_OUTBOX_DIR`, `MAIL_FROM_ADDRESS` | nur für den Treiber `file` |

## Aufbau

```
src/
  app/                    Seiten (App Router)
    (auth)/               vor der Anmeldung: prijava, registracija, lozinka/…
    (panel)/              hinter der Anmeldung: Rahmen (layout.tsx), Startseite, Bereiche
    actions/auth.ts       Server-Aktionen der Formulare (prüfen Herkunft und Eingaben)
    api/                  Route-Handler (health, me, session/logout)
    globals.css           Design: Tokens der Website (site-…), Bausteine
  components/             Bausteine (Formular, Navigation, Projektkarte …)
  i18n/request.ts         Sprache je Anfrage (next-intl ohne Sprache in der Adresse)
  lib/                    ohne Server-Geheimnisse: Navigation, Regeln, Cookie, Herkunft, CSP
  messages/{me,en,de}.json  alle Texte, gleiche Schlüssel
  middleware.ts           CSP mit Nonce, Sitzungs-Cookie verlängern
  server/                 nur Server (import "server-only")
    db.ts                 SQLite + Migrationen
    auth.ts               Registrierung, Anmeldung, Sperre, Passwort ändern/zurücksetzen
    session.ts            Sitzungen (Token nur als Hash gespeichert)
    crypto.ts             AES-256-GCM für die Kundenschlüssel
    ratelimit.ts          Kontosperre und Bremsen
    mail.ts, mail-file.ts Passwort-Mail (Control Center bzw. Postausgang)
    request.ts            Cookie, angemeldeter Benutzer, Herkunftsprüfung, Sprache
    panel.ts, load.ts     Einstieg für Seiten hinter der Anmeldung
    api.ts                Rahmen für Route-Handler
    cc/                   Datenschicht
      types.ts            Typen der Schnittstelle
      panel-data.ts       fester Satz von Funktionen (kein Durchreicher)
      client.ts           panelFor(benutzer): an ein Konto gebunden, 401 → abmelden
      cache.ts            kleiner Zwischenspeicher je Benutzer
      portal-v1.ts        Adapter für das Control Center (/api/portal/v1)
      http.ts, schemas.ts Transport (Zeitlimit 10 s) und Prüfung der Antworten
      mock/               Adapter mit Beispieldaten
scripts/                  setup, mock:invite, mock:reset, mock:reply, mock:offer, mock:issue
tests/unit, tests/http, tests/browser
docs/                     Plan, Schnittstelle, Datenmodell, Status
```

### So hängt sich ein neuer Bereich ein

1. Die Seite unter `src/app/(panel)/<adresse>/page.tsx` beginnt immer mit
   `const { panel } = await requireSection("<bereich>")` – das prüft Anmeldung und `features`.
2. Daten kommen ausschließlich über `panel.<funktion>()` (z. B. `panel.getVisitors(30)`), eingepackt in `load(…)`:
   Bei einer Störung zeigt die Seite eine neutrale Meldung, bei 401 wird abgemeldet.
3. Navigation, Rechte und Sprache müssen nicht angefasst werden (`src/lib/nav.ts`, `src/messages/*.json`).

## Sicherheit in Kürze

- Kundenschlüssel (`cpk_…`) liegen nur verschlüsselt in der Datenbank und werden erst im Moment des Aufrufs
  entschlüsselt. Sie erscheinen in keiner Seite, keiner API-Antwort, keinem Protokoll, keiner Fehlermeldung.
- Der Kunde ergibt sich allein aus dem Schlüssel des angemeldeten Kontos. Es gibt keinen Parameter „Kunde“.
- Sitzungs-Token: 32 zufällige Byte, in der Datenbank nur als SHA-256; Cookie `httpOnly`, `sameSite=lax`, `secure`
  (außer auf localhost), 30 Tage gleitend.
- Passwörter: Argon2id. Kontosperre nach 5 Fehlversuchen in 15 Minuten für 15 Minuten, dazu eine Bremse je IP-Adresse.
  „E-Mail unbekannt“ und „Passwort falsch“ sind nicht zu unterscheiden (Meldung und Antwortzeit).
- Jede schreibende Aktion prüft die Herkunft. Strenge Kopfzeilen (CSP mit Nonce, kein Einbetten), überall `noindex`.
