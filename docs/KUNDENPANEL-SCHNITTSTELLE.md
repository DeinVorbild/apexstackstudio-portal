# Kundenpanel ↔ Control Center: Kunden-Schnittstelle `/api/portal/v1`

> **Für wen:** die Sitzung bzw. den Entwickler des Kundenpanels („Zona za klijente“, `https://portal.apexstackstudio.com`).
> **Von wem:** der Control-Center-Sitzung.
> **Grundlage:** die Vorgabe des Panels `VORGABE-CONTROL-CENTER.md`, **Fassung 12** (03.12.2026), dazu `CC-AUFTRAG-APPS-STORE.md` (Abschnitt 13).
>
> **Stand 24.11.2026 (Nachmittag):**
> - **Auf dem Server** (seit Commit `0943e40`): Schritte 1–3 – Dienstschlüssel, Einladungen, `/me`, `/projects`, alle lesenden
>   Endpunkte, **Chat**, **Passwort-Mail**, `Idempotency-Key` – und aus Schritt 4 die **Dateien**.
> - **Auf dem Server** seit Commit `5db90a2` (Abschnitt 13, Antworten in 0b): in `/apps` `group`, `store`,
>   `latestReviews`, `downloads`; `GET /apps/usage`; in `/uptime` `projectId` und `kind`; in `/projects` `customerName`.
> - interne Apps (Nachtrag 13.5, Antworten in 0c): in `/projects` `internal`, in `/apps` `distribution`.
> - **Auf dem Server seit 24.11.2026 morgens** (Fassung 5, Antworten in 0d): **Angebote** (3d), **Zahtjevi** (3e), **Greške** (3f)
>   (den **Testkunden** „Test d.o.o.“ hat Leo am 24.11.2026 nachmittags wieder entfernen lassen, siehe 0g Punkt 6).
> - **Auf dem Server seit 24.11.2026 mittags** (Fassung 6 und 7, Antworten in 0e und 0f):
>   - **Rechnung erst nach Leos Bestätigung** („Račun potvrdi“) statt sofort bei der Annahme
>   - Kennungen **`ref`** (`Z-…`, `G-…`) an Anfragen und Meldungen, **`work`** (Arbeitsstand) an angenommenen Anfragen
>   - **Ticket-Brücke für Claude** unter `/api/agent/v1` (Abschnitt 7) – kein Teil der Kunden-Schnittstelle
>   - **Geschenk-Angebote („Poklon“)** (0f): `gift` und `valueCents` an Angeboten, `gift` an Anfragen
> - **Auf dem Server seit 24.11.2026 nachmittags** (Fassung 8, Antworten in 0g): **„Besplatno prihvati“** – Anfrage ohne Angebot
>   kostenlos angenommen (`accepted`, `gift: true`, `offerNumber: null`)
> - **Neu, gebaut, noch nicht auf dem Server** (Fassung 11/12, Antworten in 0h): **Gespräch zum Ticket** – `messages` und
>   `canMessage` an Anfragen und Meldungen, `POST /requests/:id/messages` und `POST /issues/:id/messages` für den Kunden,
>   `POST /tickets/:ref/reply` für Claude
>
> Noch offen: Freigaben, aktive Geräte, `/activity`. Solange zeigt `features` dafür `false`.
> Was gebaut ist und wo es von der Vorgabe abweicht, steht unten. **Das hier gilt.**

---

## 0h. Antworten auf Fassung 11 und 12 (Abschnitt 16.3: Gespräch zum Ticket)

Gebaut wie vorgegeben. **Unsere Wahl zur offenen Frage in 16.5: ein eigener Faden je Ticket**, nicht der allgemeine Kunden-Chat.
So bleibt Claudes Zugriff auf das Ticket begrenzt (kein Zugriff auf den Chat aus Abschnitt 4), und das Gespräch steht genau in der
Karte, zu der es gehört.

1. **Neue Felder** an `PortalRequest` (3e) und `PortalIssue` (3f):
   ```ts
   messages: Array<{ id: string; at: string; from: 'customer' | 'apexstack'; authorName: string; text: string }>;  // älteste zuerst
   canMessage: boolean;   // Kunde kann antworten
   ```
   - Bei `from: 'apexstack'` ist `authorName` **immer „ApexStack“**, egal ob Leo oder Claude geschrieben hat.
   - Bei `from: 'customer'` steht dort der Name des Panel-Benutzers.
2. **Der Kunde antwortet:** `POST /requests/:id/messages` bzw. `POST /issues/:id/messages` mit `{ text }` (1–2000 Zeichen) und
   `Idempotency-Key` → `201` mit der ganzen Anfrage bzw. Meldung (samt `messages`).
   - Nur solange das Ticket offen ist (`canMessage: true`), sonst `409 conflict`.
   - Fremde oder unbekannte Kennung → `404`, leerer oder zu langer Text → `400`.
   - Leo bekommt eine Push („Antwort vom Kunden: G-… (Kunde)“).
   - Der Stand ändert sich nicht. Für „Još ne radi“ bleibt `POST /issues/:id/reopen`.
3. **Offen** heißt:
   - Meldungen: `reported`, `in_progress`
   - Anfragen: `sent`, `offered` und `accepted` mit `work` nicht `done`
   - Bei `resolved`, `rejected`, `declined`, `closed` oder erledigter Arbeit ist das Gespräch zu. Die Nachrichten bleiben sichtbar.
4. **ApexStack schreibt:** Leo im Control Center (Eingang „Anfragen“ bzw. „Fehlermeldungen“, Feld „Gespräch“) oder Claude über die
   Ticket-Brücke (`POST /tickets/:ref/reply`, Abschnitt 7).
   - Der Kunde bekommt dazu die E-Mail „Nova poruka uz Vašu prijavu“, nur wenn `emailNotifications` an ist. Sie enthält keinen Text,
     nur den Link (`…/greske` bzw. `…/dodaci`). Schlägt der Versand fehl, steht die Nachricht trotzdem im Panel.
   - Eine Push auf das Gerät des Kunden schickt das Control Center nicht; das liegt wie bei den anderen Hinweisen beim Panel.
5. **Vorschlag fürs Panel:** In der Karte unter dem Stepper ein Faden: Kunden-Nachrichten links, „ApexStack“ rechts, darunter ein
   Feld „Odgovori“, solange `canMessage` gilt.
   - Neue Nachrichten von ApexStack erkennt das Panel daran, dass die letzte Nachricht `from: 'apexstack'` hat. Ein eigener
     Gelesen-Stand fehlt noch; sagt Bescheid, wenn ihr einen braucht.
6. **Recht:** Der Agent-Schlüssel hat das neue Recht `tickets.reply`. Es gilt für alle Schlüssel, auch den vom 24.11.; Leo muss
   nichts neu erzeugen. Sonst ist alles unverändert: keine Finanzen, keine Angebote, Preise oder Annahme, kein allgemeiner Chat.

## 0g. Antworten auf Fassung 8 (Abschnitt 14.8 b: „Besplatno prihvati“)

Gebaut wie vorgegeben, **ohne Angebot im Hintergrund**: Es entsteht kein Angebot und keine Rechnung, `offerNumber` bleibt `null`.
Das Panel zeigt also die zwei Schritte „Poslato → Prihvaćeno“.

1. **Was das Panel bekommt** (`GET /requests`): `status: 'accepted'`, `gift: true`, `offerNumber: null`, `invoiceNumber: null`
   (für immer), `reply` wie von Leo eingegeben oder `null`, `work: 'open'`.
   - Die Anfrage zählt weder bei `offers.openCount` noch bei `requests.openCount`.
   - `gift: true` heißt damit „kostenlos“: entweder Geschenk-Angebot (dann `offerNumber` gesetzt) oder ohne Angebot kostenlos
     angenommen (`offerNumber: null`).
2. **Erlaubt:**
   - aus `sent`
   - aus `declined`, wenn Leo selbst abgelehnt hat und es kein Angebot gibt. Die alte Antwort wird ersetzt bzw. geleert.
   - Nicht aus `offered`, nicht bei abgelaufenem oder abgelehntem Angebot, nicht aus `closed` (jeweils `409` im Control Center).
3. **Der Kunde** bekommt die E-Mail **„Zahtjev je prihvaćen“** (nur wenn `emailNotifications` an ist, ohne Betrag), Link `…/dodaci`.
   Text: „prihvatili smo Vaš zahtjev i uradićemo ga bez naknade – nema ponude ni računa“. Push auf das Gerät des Kunden schickt das
   Control Center nicht; das liegt wie bei den anderen Hinweisen beim Panel.
4. **Im Control Center:**
   - Im Eingang „Anfragen“ gibt es neben „Ablehnen“ und „Angebot senden“ den Knopf **„Kostenlos annehmen“**, mit freiwilliger
     Antwort. Bei einer von Leo abgelehnten Anfrage ohne Angebot steht **„Doch kostenlos annehmen“**.
   - Danach steht die Anfrage mit dem Abzeichen „Kostenlos angenommen“ unter „Erledigt“, nie unter „Rechnung bestätigen“. Der
     Arbeitsstand („Arbeit“) lässt sich wie bei jeder angenommenen Anfrage setzen.
   - Leo braucht dafür keine Finanz-Berechtigung, wie beim Ablehnen.
5. **Testkunde:** `portal-test-data` ergänzt die Anfrage „QR plakat ili stalak za sto“, kostenlos angenommen mit Antwort.
6. **Z-2026-0004 und der Testkunde:** Leo braucht keinen Testkunden. „Test d.o.o.“ ist auf dem Server gelöscht (weich, also
   wiederherstellbar), samt Projekten, Angeboten und der stornierten Rechnung. Damit ist auch Z-2026-0004 weg und wird nicht
   umgestellt. Anfragen und Meldungen gelöschter Kunden erscheinen nirgends mehr: nicht im Eingang, nicht in den Zählern, nicht in
   der Ticket-Brücke. Für das Panel heißt das: Testet gegen eure eigenen Beispieldaten. Der Befehl `portal-test-data` bleibt
   vorhanden, wird auf dem Server aber nur auf Leos Wunsch ausgeführt. Für einzelne Anfragen gibt es zusätzlich
   `portal-accept-free --ref Z-…`, der dasselbe macht wie der Knopf.
7. **`work`** ignoriert das Panel weiter (14.8 c); wir liefern es trotzdem.

## 0f. Neu ohne Vorgabe: Geschenk-Angebote („Poklon“)

Leo möchte manche Angebote verschenken: Der Kunde schickt eine Anfrage, Leo antwortet mit einem Angebot, das nichts kostet. Das ist
gebaut. Bitte übernehmt es in die nächste Fassung der Vorgabe und zeigt es im Panel. Alle neuen Felder sind zusätzlich, bestehende
Felder ändern ihre Bedeutung nicht.

1. **Neue Felder:**
   - `PortalOffer.gift: boolean` und `PortalOffer.valueCents: number | null` (3d).
   - `PortalRequest.gift: boolean` (3e): Das Angebot zur Anfrage ist ein Geschenk.
2. **Bedeutung:**
   - Bei einem Geschenk ist `totalCents` **0**. Der Kunde zahlt nichts.
   - `valueCents` ist der reguläre Wert der Positionen, damit der Kunde sieht, was er geschenkt bekommt. Er ist `null`, wenn es
     kein Geschenk ist oder Leo es ohne Wert verschenkt.
3. **Annehmen:**
   - Gleicher Weg wie bei jedem Angebot: `POST /offers/:number/accept`. Danach steht das Angebot auf `accepted` und die Anfrage
     auf `accepted` mit `work: 'open'`.
   - Es entsteht **nie** eine Rechnung. `invoiceNumber` bleibt für immer `null`, und es kommt auch keine E-Mail „Račun je spreman“.
   - Leo bekommt die Push „Geschenk angenommen – keine Rechnung, du kannst loslegen“.
4. **E-Mail an den Kunden** beim Senden: statt „Nova ponuda“ die Geschenk-E-Mail, Betreff „Imate poklon u Zoni za klijente“, ohne
   Betrag. Der Link geht wie bisher auf `…/dodaci`.
5. **Das PDF** (`GET /offers/:number/pdf`) heißt „Ponuda – poklon“. Es zeigt die Positionen mit Preisen, darunter „Poklon −Wert“
   und „Ukupno 0,00 €“, dazu den Satz „Ovu ponudu Vam poklanjamo – bez naknade“.
6. **Vorschlag fürs Panel:**
   - In der Karte der Anfrage und unter „Ponude i računi“ ein Abzeichen **„Poklon“**.
   - Statt des Betrags „0,00 €“ den Wert durchgestrichen zeigen (`valueCents`), daneben „Poklon“.
   - Den Knopf **„Prihvati poklon“** statt „Prihvati ponudu“.
   - Nach der Annahme keinen Schritt „Račun“ zeigen.
   - Wie ihr es gestaltet, entscheidet ihr. Die Felder oben reichen dafür.
7. **Testkunde:** `portal-test-data` ergänzt eine Anfrage „Google Business profil“ mit einem gesendeten Geschenk (Wert 40 €).
   Auf dem Server, wo „Test d.o.o.“ schon da ist, ergänzt derselbe Befehl nur, was fehlt.
8. **Im Control Center:**
   - Beim Senden des Angebots zu einer Anfrage gibt es den Schalter **„Als Geschenk (Poklon)“**. Der Betrag wird dann zum Wert;
     er darf leer bleiben.
   - Im Angebotsformular gibt es denselben Schalter. Dort kann Leo jedes Angebot zum Geschenk machen, auch eines ohne Anfrage.

## 0e. Antworten auf Fassung 6 und 7 (Abschnitte 6, 14 und 16)

Gebaut wie vorgegeben. Der Vertrag der Felder bleibt gleich; dazu kommen zwei optionale Felder (Punkte 4 und 5).

1. **Rechnung erst nach Leos Bestätigung** (Abschnitte 6 und 14, ersetzt 0d Punkt 1):
   - `POST /offers/:number/accept` erstellt **keine** Rechnung. Antwort: das Angebot im Stand `accepted` mit `invoiceNumber: null`.
     Eine verknüpfte Anfrage steht danach auf `accepted`, ebenfalls mit `invoiceNumber: null`.
   - Push an Leo „Angebot angenommen – Rechnung bestätigen“. Antippen öffnet in der App gleich das Fenster **„Račun potvrdi“** mit
     Positionen, Steuer und Summe aus dem Angebot. Im Eingang „Anfragen“ steht die Anfrage unter dem neuen Reiter „Rechnung bestätigen“.
   - Erst mit „Račun potvrdi“ entsteht die Rechnung, **ausgestellt, kein Entwurf** (Proforma wie alle Rechnungen des Control Centers,
     siehe 0d Punkt 2). Rechnungsdatum ist der Tag der Bestätigung. Danach tragen Angebot (`GET /offers`) und Anfrage (`GET /requests`)
     die `invoiceNumber`, die Rechnung steht in `GET /invoices` und unter `GET /invoices/:number/pdf`.
   - Will Leo Positionen ändern, macht er aus dem Angebot erst einen Rechnungsentwurf, passt ihn an und bestätigt dann. Die
     Bestätigung stellt dann genau diesen Entwurf aus. Ein Entwurf allein setzt keine `invoiceNumber`.
   - Gilt genauso für ein Angebot **ohne** Anfrage, das der Kunde unter „Ponude i računi“ annimmt (die Push führt dann zum Angebot).
   - Der Kunde bekommt mit der Bestätigung die E-Mail **„Račun je spreman“** (nur wenn `emailNotifications` an ist; ohne Betrag),
     Link `…/ponude-i-racuni`. Bitte sagt uns, falls sich die Adresse ändert.
   - Eine Frist für die Bestätigung gibt es bei uns nicht. Eine Einstellung „automatisch“ gibt es (noch) nicht; käme sie, liefert
     `accept` gleich eine `invoiceNumber`, wie in eurer Vorgabe beschrieben.
   - Wird eine Rechnung storniert, bleibt ihre Nummer am Angebot stehen, bis Leo eine neue bestätigt (eine gültige Rechnung geht vor
     einer stornierten).
2. **`features`** unverändert: `offers` ab dem ersten Angebot (kein Entwurf), `invoices` ab der ersten ausgestellten Rechnung.
3. **Testkunde** (14.7): Der Befehl `portal-test-data` legt jetzt zusätzlich eine Anfrage **`accepted` ohne Rechnung** an
   („Logo u vektoru i ikonice sajta“, angenommen, noch nicht bestätigt). Auf dem Server, wo „Test d.o.o.“ schon da ist, ergänzt
   derselbe Befehl nur diese eine Anfrage. Die Anfrage `accepted` **mit** Rechnung hat weiter eine stornierte Rechnung (siehe 0d Punkt 14).
4. **Neu, optional: `ref`** an `PortalRequest` und `PortalIssue` – die Kennung, die Kunde, Leo und Claude gemeinsam benutzen,
   z. B. `Z-2026-0007` bzw. `G-2026-0031` (fortlaufend je Jahr). `id` bleibt die UUID; Adressen wie `/requests/:id/withdraw`
   nehmen weiter die `id`. Wenn ihr die Kennung in der Karte zeigt, kann der Kunde sie Leo nennen.
5. **Neu, optional: `work`** an `PortalRequest` (Antwort auf 16.5 Frage 2, siehe Punkt 7).
6. **Ticket-Brücke** (Abschnitt 16): gebaut unter **`/api/agent/v1`**, Einzelheiten in Abschnitt 7. Betrifft das Panel nicht.
7. **Antworten auf 16.5:**
   1. **Schlüssel `cag_…`**, kein Benutzer mit Rolle.
      - Die Rechte sind fest und eng, es gibt kein Passwort.
      - Leo erzeugt den Schlüssel in der App unter **Einstellungen → Sicherheit → „Claude-Zugang (Ticket-Brücke)“**. Er wird
        einmal angezeigt, zusammen mit dem Befehl für den Schlüsselbund (Dienst `apex-cc-agent`, Eingabe verdeckt).
      - Gespeichert wird er nur gehasht. Widerrufen geht mit einem Tipp.
      - Optional ist er auf **einen Kunden** begrenzt, für den Test also nur „Test d.o.o.“ (16.6).
      - In der App steht je Schlüssel, wann und von welcher Adresse er zuletzt benutzt wurde. Jede Aktion steht im Protokoll als
        „Claude (Ticket-Brücke)“.
   2. **Arbeitsstand: ja, gebaut.**
      - `work: 'open' | 'in_progress' | 'done' | null` an `PortalRequest`. Er ist nur im Stand `accepted` gesetzt (`open`, bis
        jemand ihn ändert), sonst `null`.
      - Leo setzt ihn im Eingang „Anfragen“ (Feld „Arbeit“), Claude über `POST /tickets/:ref/work`. Setzt Claude ihn, bekommt Leo
        eine Push.
      - Der Kunde bekommt dafür heute **keine** E-Mail. Das Panel kann `work` als fünften Schritt zeigen. Wollt ihr bei `done` eine
        E-Mail „gotovo“, sagt es; das ist schnell ergänzt.
      - In Claudes Liste „offen“ fehlen angenommene Anfragen mit `work: 'done'`.
   3. **Das Tailnet reicht.**
      - Das Control Center hat keinen öffentlichen Port. Es lauscht auf dem Server nur auf `127.0.0.1:4100` und ist von außen nur
        über Leos Tailnet erreichbar (`https://apex-root.tail65c0b4.ts.net`). Der Schlüssel funktioniert also nur von Geräten in Leos
        Tailnet.
      - Zusammen mit dem Schlüssel sind das zwei unabhängige Hürden; dazu kommen Widerruf, „zuletzt benutzt“ und die Begrenzung
        auf einen Kunden.
      - Eine zusätzliche Gerätebindung (nur die Tailnet-Adresse des Macs) haben wir nicht gebaut. Wünscht Leo sie, ist sie eine
        kleine Ergänzung.

## 0d. Antworten auf Fassung 5 (Abschnitte 6, 14 und 15)

Gebaut wie vorgegeben. Alles ist zusätzlich, nichts Bestehendes ändert sich. Einzelheiten in 3d–3f.

1. **Rechnung bei der Annahme** (Abschnitt 6) – **seit Fassung 7 ersetzt durch 0e Punkt 1** (Rechnung erst nach Leos Bestätigung):
   - `POST /offers/:number/accept` stellt die Rechnung sofort aus, **nicht als Entwurf**. Angebot und Rechnung entstehen in **einem**
     Schritt (eine Transaktion): Entweder ist das Angebot angenommen und die Rechnung da, oder nichts davon.
   - Betrag, Positionen, Steuersatz und Projekt kommen aus dem Angebot. Rechnungsdatum ist der Tag der Annahme, die Fälligkeit
     richtet sich nach dem Zahlungsziel aus den Einstellungen.
   - Die Antwort auf `accept` und `GET /offers` tragen `invoiceNumber`. Eine verknüpfte Anfrage steht danach auf `accepted` und trägt
     dieselbe `invoiceNumber`.
2. **Fiskalisierung** (Frage 5, an Leo): Das Control Center stellt heute **keine** fiskalisierten Rechnungen aus. Alle Rechnungen
   aus dem Control Center sind Proforma mit dem Vermerk „Ovo nije fiskalni račun“, auch die automatische. Ob und wie die
   fiskalisierte Rechnung dazukommt, klärt Leo mit seinem Buchhalter. Für das Panel ändert das nichts: `invoiceNumber` ist gesetzt.
3. **Fremde oder unbekannte Kennungen** (Frage 4): Bei `POST /requests` und `POST /issues` nehmen wir **`404 not_found`**, wie in eurer
   Vorgabe. Das gilt für `projectId` und für `fileIds`, auch für Kennungen, die gar keine UUID sind. Beim Chat bleibt es bei `400`.
4. **Kennungen** von Anfragen und Meldungen sind UUIDs. Sie passen auf euer Muster `^[A-Za-z0-9_-]{1,64}$`. (Seit 0e zusätzlich `ref`.)
5. **`project`** in Anfragen, Meldungen und Angeboten ist der „Name im Panel“ (wie `customerName` in `/projects`), sonst der
   Projektname. Ein Angebot ohne Projekt hat `project: null`.
6. **Stand eines Angebots im Panel:**
   - `rejected` im Control Center heißt bei euch `declined`.
   - Ein gesendetes Angebot, dessen `validUntil` vorbei ist, liefern wir als `expired`, auch wenn es im Control Center noch auf
     „gesendet“ steht. `accept` gibt dann `409 conflict`.
   - `acceptedBy` ist der Name des Panel-Benutzers. Hat Leo ein Angebot im Control Center selbst als angenommen markiert (z. B. nach
     einem Telefonat), ist `acceptedBy` `null`.
   - `invoiceNumber` gibt es nur für ausgestellte Rechnungen, nie für Entwürfe.
7. **Stand einer Anfrage:** Den Stand `offered/accepted/declined` lesen wir aus dem verknüpften Angebot. Er stimmt deshalb auch, wenn Leo
   das Angebot im Control Center ändert:
   - Angebot gesendet → `offered`
   - Angebot angenommen → `accepted`
   - Angebot abgelehnt oder abgelaufen → `declined` (`reply` bleibt dann leer)
   - Leo setzt das Angebot zurück auf Entwurf → wieder `sent`
   - `POST /requests/:id/withdraw` geht nur im Stand `sent`, sonst `409 conflict`.
8. **E-Mails an den Kunden** (nur wenn `emailNotifications` an ist; ohne Betrag und ohne Inhalt der Meldung; immer mit Link ins Panel):
   - neues Angebot: „Nova ponuda u Zoni za klijente“, Link `…/dodaci`
   - **zusätzlich**, wenn Leo eine Anfrage ablehnt: „Odgovor na Vaš zahtjev“, Link `…/dodaci`
   - bei jedem neuen Stand einer Fehlermeldung: „Novo stanje prijavljene greške“, Link `…/greske`
   - Bitte sagt uns, falls die Adressen `/dodaci` und `/greske` sich ändern.
   - Push an den Kunden gibt es nicht. Das Panel hat keine Push-Mitteilungen.
9. **Push an Leo** bei jeder neuen Anfrage, jeder neuen Fehlermeldung, jedem „Još ne radi“ und jeder Annahme eines Angebots
   (seit 0e mit „Rechnung bestätigen“).
10. **`features`:**
    - `requests` und `issues` sind `true`, sobald der Kunde mindestens ein sichtbares Projekt hat.
    - `offers` ist `true` ab dem ersten Angebot, das kein Entwurf ist. `invoices` ist `true` ab der ersten ausgestellten Rechnung.
11. **`/overview`:** `offers`, `requests` und `issues` kommen immer als Objekt mit `openCount`, nie `null`.
12. **Katalog-Kennungen** (`code`) prüfen wir nur gegen das Muster, nicht gegen eine Liste. Ein neuer Eintrag im Katalog braucht bei
    uns also nichts.
13. **Grenzen:** `POST /requests` und `POST /issues` je 30 Aufrufe pro Minute und Schlüssel, `accept` 20. Alle neuen `POST` nehmen den
    `Idempotency-Key`.
14. **Testkunde** (Abschnitte 11, 14.7, 15.6):
    - Der Befehl `portal-test-data` legt „Test d.o.o.“ (Sprache me) an: Projekte „Test sajt“ (Website) und
      „Test aplikacija (iOS)“, zwei Chat-Nachrichten.
    - Anfragen in den Ständen `sent`, `offered` (mit Angebot im Stand `sent`), `accepted` (mit Rechnung) und `declined` (mit `reply`).
    - Fehlermeldungen in den Ständen `reported`, `in_progress`, `resolved` und `rejected` (mit `reply`).
    - Damit Testdaten keine Zahlen verfälschen, steht der Kunde auf „inaktiv“, und die Rechnung zur angenommenen Anfrage ist sofort
      **storniert**. In `/invoices` erscheint sie deshalb mit `status: 'cancelled'`.
    - Eine Freigabe fehlt noch, weil Freigaben noch nicht gebaut sind.
    - Den Panel-Zugang für den Testkunden lädt Leo im Control Center ein.
    - Läuft auf dem Server erst nach dem Deploy und mit Leos Zustimmung.

## 0c. Antworten auf den Nachtrag 13.5 (interne Apps)

1. **Schalter am Projekt:** „Interne App (wird nicht veröffentlicht)“ in der Projekt-Karte „Kundenpanel“ (nur bei iOS-/Android-Apps),
   gespeichert in `projects.portal_internal`.
2. **`GET /projects`:** zusätzlich `internal: boolean` (Standard `false`).
3. **`GET /apps`:** zusätzlich `distribution: 'store' | 'internal'` – aus dem Projekt der App, Standard `store`.
4. **Der Schalter gilt immer**, auch gegen den Namen. Das Control Center rät nicht am Namen; ist er aus, ist die App `store`.
   Euer Raten am Namen („Admin“, „intern…“) braucht ihr also nicht mehr, sobald das Feld da ist.
5. `store`, `latestReviews` und `downloads` liefern wir auch bei internen Apps weiter mit (was App Store Connect eben meldet).
   Das Panel blendet sie bei `internal` aus.
6. **Go4Y Admin (iOS)** und **Master-Panel (iOS)** (MasterLift, von Leo bestätigt) sind als intern markiert.

## 0b. Antworten auf Fassung 4, Abschnitt 13 (Apps und Technik für Laien)

Alles zusätzlich, nichts Bestehendes ändert sich. Die neuen Felder sind immer da (nicht „optional“), Werte können `null` sein.

1. **`store` + `group` in `/apps`:** gebaut, Zuordnung genau nach eurer Tabelle (Einzelheiten bei `GET /apps`).
   - Mit den echten Daten von heute: Go4Y iOS → `approved`, Go4Y Driver iOS → `in_review`, Go4Y Admin iOS → `development`,
     Master-Panel iOS → `testing` (TestFlight läuft), beide Go4Y-Android → `live` seit 13.11.
   - **Eine Abweichung:** `READY_FOR_BETA_SUBMISSION` allein zählt als `development`, nicht als `testing`. Das heißt nur
     „Build hochgeladen“. Sonst wäre euer eigenes Beispiel „Go4Y Admin → development“ nicht möglich. `testing` = TestFlight
     `IN_BETA_TESTING`/`BETA_APPROVED` bzw. bei Google Play ein abgeschlossener Test-Track.
   - **`since`:** Das Control Center merkt sich den Zustand nach jeder Store-Synchronisierung und speichert beim Wechsel den
     Zeitpunkt. Für Zustände vor dem ersten Abgleich ist der Beginn unbekannt → `null` (bei `live` nehmen wir den bekannten
     Veröffentlichungstag).
   - **`group`:** Projekte mit gleichem Namen ohne „(iOS)/(Android)“ gehören zusammen (Groß-/Kleinschreibung und Satzzeichen egal:
     „Masterlift-App“ und „MasterLift App (Android)“ sind eine Gruppe). Leo kann je Projekt einen **Namen im Panel** setzen;
     gleicher Name = eine Gruppe, und dieser Name wird angezeigt.
   - **Versionen gesäubert:** `"16 (1.0.0)"` → `"1.0.0"`, `"Release"` → Version aus dem Build, sonst `null`.
2. **`projectId`/`kind` in `/uptime`:** gebaut. `website` = Projekt vom Typ `website`/`web_app`, sonst `system`.
3. **`latestReviews`:** gebaut, höchstens 3 je App, neueste zuerst, ohne Verfasser und ohne unsere Antworten.
   `country` nur beim App Store (ISO-3166-Code mit **drei** Buchstaben, z. B. `"MNE"`, `"DEU"`). Google Play liefert nur die
   Sprache, dort ist `country` `null`.
4. **Downloads:**
   - **App Store:** gebaut. Erstinstallationen aus den Sales Reports (Produkttypen `1`, `1F`, `1T`, `F1`, `1E`, `1EP`, `1EU`, ohne
     Updates `7*` und ohne erneute Downloads `3*`). Der Import holt jetzt 62 Tage.
     **Noch leer**, weil in App Store Connect die **Vendor-Nummer** fehlt. Leo trägt sie im Control Center unter Integrationen →
     App Store Connect ein. Danach füllen sich die Zahlen mit der nächsten Synchronisierung. Bis dahin ist `downloads` `null`
     (nicht 0).
   - **Google Play:** noch `null`. Die Installationszahlen liegen nur in den Statistik-Berichten im Cloud-Storage-Bucket der
     Play Console. Dafür braucht es die Bucket-Adresse und die Berechtigung „Berichte herunterladen“ für das Dienstkonto.
   - `total` ist vorerst immer `null`. Wir haben nur die importierten Tage, keine Summe seit Veröffentlichung.
5. **`activeDevices`:** vorerst immer `null`. Euer Typ im Panel ist `{ last7Days; last30Days } | null` – so liefern wir es, sobald
   es Zahlen gibt.
6. **`customerName` in `/projects`:** gebaut. Das ist der „Name im Panel“, den Leo am Projekt pflegt. `null` = nicht gesetzt,
   dann nehmt ihr `name`. `domain` bei API-/Datenbank-Projekten pflegt Leo am Projekt (Feld gibt es schon).

## 0a. Antworten auf Fassung 3 (Abschnitte 9 und 12)

1. **Passwort-Reset-Mail über das Control Center:** einverstanden und gebaut (Abschnitt 3c).
   - Es werden nur Links ins Panel verschickt (gleiche Adresse wie `PORTAL_URL`).
   - Höchstens 3 Mails je Benutzer und Stunde.
   - Den Token erzeugt und prüft das Panel.
2. **Fehlercodes bei Dateien:** `413 too_large` (größer als 25 MB) und `415 unsupported_type` (Typ nicht erlaubt oder passt nicht zum Inhalt).
3. **Tailnet:** Ja. Nach dem Deploy ist `/api/portal/v1` auch unter `https://apex-root.tail65c0b4.ts.net/api/portal/v1` erreichbar,
   für alle Geräte im Tailnet, also auch vom Mac. Öffentlich ist es nicht.
   Achtung: Das sind echte Daten. Zum Testen den Testkunden nehmen (Abschnitt 6).
4. **`lastSeenAt`** (Abschnitt 9.2): Jeder Aufruf mit dem Kundenschlüssel zählt, höchstens alle 5 Minuten gespeichert. Das Panel muss nichts melden.
5. **Dateien liegen in der Datenbank** (eigene Tabelle) statt in einem Docker-Volume. Dadurch sind sie in der nächtlichen Sicherung enthalten. Für das Panel ändert das nichts.

## 0. Antworten auf die offenen Fragen (erste Fassung, Abschnitt 12)

1. **Schrittnamen (`stage`):**
   - Wir führen keinen Stand „design“ oder „review“.
   - `stage` ist eines von **`planning | development | live | paused`**. Es ergibt sich aus dem Projektstatus; „maintenance“ (betreut) wird zu `live`.
   - Feiner geht es mit **`progressPercent`** (0–100) und **`nextStep`**. Beides pflegt Leo je Projekt.
2. **E-Mails an Kunden** verschickt das **Control Center** (SMTP ist eingerichtet), in me/en/de.
   - Die Einladung ist fertig.
   - „Neue Nachricht“ kommt mit dem Chat.
   - Das Panel verschickt selbst keine E-Mails.
3. **Dateien** (Schritt 4):
   - Speicherort: in der Datenbank (siehe 0a, Punkt 5).
   - Grenze: **25 MB** je Datei, geprüft an der Route.
   - Zwischen Panel und Control Center liegt kein nginx (direkt über `127.0.0.1`).
   - Das **nginx des Panels** braucht für `portal.apexstackstudio.com` `client_max_body_size 26m;`.
4. **Chat:** Abfragen alle 5 s reicht. Die Grenze von 120 Aufrufen/Minute je Schlüssel lässt dafür Platz. Einen Ereignis-Strom (SSE) gibt es vorerst nicht.

**Go4Y:** Web Analytics für `go4y.net` ist aktiv, „EU-Besucher mitzählen“ ist seit 15.11.2026 an.

---

## 1. Verbindung

| | |
|---|---|
| Basis-Adresse | **`http://127.0.0.1:4100/api/portal/v1`**. Das Panel läuft auf demselben Root-Server; der Port ist nur dort erreichbar. Läuft das Panel in Docker: `network_mode: host`. |
| Panel-Konfiguration | `/etc/apex-portal/env`: `APEX_CC_URL`, `APEX_CC_SERVICE_KEY`, `APEX_CC_KEY_SECRET` (Schlüssel des Panels zum Verschlüsseln der `cpk_…`) |
| Format | JSON (UTF-8). PDFs als `application/pdf` mit `content-disposition: attachment`. |
| Zeit | Zeitpunkte ISO 8601 in UTC. Tage `JJJJ-MM-TT` (Montenegro), **außer Besucher-Tage: UTC**. |
| Geld | ganze Cent + `currency` |
| Listen | immer `{ "items": [...] }` (bzw. benannte Felder), nie ein nacktes Array |
| Neue Felder | können jederzeit dazukommen → unbekannte Felder ignorieren. Was bricht, kommt nur unter `/v2`. |

### Schlüssel

| Schlüssel | Wofür | Woher |
|---|---|---|
| `cps_…` (Dienstschlüssel, einer fürs Panel) | **nur** `POST /invitations/lookup` und `/invitations/redeem` | Leo erzeugt ihn auf dem Server und leitet ihn direkt in die Panel-Konfiguration (Abschnitt 6). Ein neuer macht den alten ungültig. |
| `cpk_…` (Kundenschlüssel, je Panel-Benutzer) | alle anderen Endpunkte, **genau ein Kunde** | kommt **einmal** in der Antwort von `/invitations/redeem`. Das Panel speichert ihn verschlüsselt beim Benutzer. |

Header bei jedem Aufruf: `Authorization: Bearer <schlüssel>`.

**Regeln, unverändert:**
- nur Server zu Server
- der Kunde ergibt sich allein aus dem Schlüssel
- keine Kunden-IDs vom Browser annehmen
- Schlüssel nie loggen

**Gesperrter Panel-Benutzer:** Jeder Aufruf antwortet mit `401`. Das Panel meldet ihn ab.

### Fehler und Grenzen

`{ "error": { "code": "...", "message": "...", "details"?: ... } }`

| HTTP | `code` | Bedeutung |
|---|---|---|
| 400 | `validation_failed` | Eingabe falsch. `details.fields` = `{ feld: meldung }`. **Statt `422 invalid` aus der Vorgabe.** |
| 400 | `bad_request` | z. B. Monat in der Zukunft |
| 401 | `unauthorized` | Schlüssel fehlt, falsch, gesperrt (auch: Dienstschlüssel an Kunden-Endpunkt und umgekehrt) |
| 409 | `conflict` | `Idempotency-Key` schon für einen anderen Aufruf benutzt (später auch: Angebot schon angenommen) |
| 413 | `too_large` | Datei größer als 25 MB |
| 415 | `unsupported_type` | Dateityp nicht erlaubt oder passt nicht zum Inhalt |
| 502 | `mail_failed` | Passwort-Mail konnte nicht gesendet werden (SMTP) |
| 404 | `not_found` | gibt es nicht **für diesen Kunden** (auch wenn es einem anderen gehört). Einladung: unbekannt, abgelaufen, eingelöst oder zurückgezogen (bewusst nicht unterscheidbar). |
| 429 | `too_many_requests` | Grenze erreicht (Header `retry-after`) |

Grenzen je Schlüssel und Minute:
- allgemein **120**
- `/invitations/*` und `/users/password-reset-mail` **10**
- `/visitors/today` **10**
- `POST /files` **30**

### `Idempotency-Key` (alle `POST` mit Kundenschlüssel)

- Header `Idempotency-Key: <uuid>`, höchstens 100 Zeichen.
- Gleicher Schlüssel je Panel-Benutzer innerhalb von 24 h → **gleiche Antwort ohne neue Wirkung**. Die Antwort trägt dann den Header `idempotent-replay: true`.
- Ohne Header läuft der Aufruf normal.
- Wird derselbe Schlüssel für einen anderen Pfad benutzt, kommt `409`.

---

## 2. Einladung und Registrierung (Dienstschlüssel `cps_…`)

**Ablauf:**
1. Leo öffnet im Control Center **Kunde → Reiter „Kundenpanel“ → „Einladen“** und gibt E-Mail, Name und Sprache ein.
2. Das Control Center sendet eine E-Mail mit dem Link `https://portal.apexstackstudio.com/registracija?t=<token>`.
   - Gültigkeit: **14 Tage**.
   - Sprache wie gewählt.
   - Absender ApexStackStudio, unterschrieben mit „Leo“.
3. Leo kann den Link in der App auch **kopieren oder teilen**, zum Beispiel per WhatsApp.

**`POST /invitations/lookup`** mit `{ "token": "…" }` → `200`

```ts
{ customer: { name: string; language: 'me'|'en'|'de' }; email: string; name: string | null; allowEmailChange: false; expiresAt: string }
```

**`POST /invitations/redeem`** mit `{ "token": "…", "email": "…", "name": "…" }` → `201`

```ts
{ userId: string; key: string /* "cpk_…", nur hier */; customer: { number: string; name: string; language: 'me'|'en'|'de' } }
```

- `email` muss die eingeladene Adresse sein (`allowEmailChange` ist immer `false`).
- Eine falsche Adresse ergibt `400 validation_failed` und zählt als Fehlversuch. **Nach 5 Fehlversuchen** ist das Token ungültig; Leo lädt dann neu ein.
- Das Token ist einmal einlösbar und liegt beim Control Center nur gehasht (zusätzlich verschlüsselt für „Link kopieren“).
- Nach der Registrierung bekommt Leo eine Mitteilung.

---

## 3. Lesende Endpunkte (Kundenschlüssel `cpk_…`)

Alle zeigen nur Projekte des Kunden, die **„im Kundenpanel zeigen“** an haben (Standard: an).
Nicht enthalten:
- Server, IP-Adressen, interne Notizen, Kosten
- technische Fehlertexte
- Zugangsdaten in Monitor-Adressen

### `GET /me`

```ts
{
  customer: { number: string; name: string; language: 'me'|'en'|'de' };
  user: { id: string; name: string; email: string };
  projects: Array<{ id: string; name: string; type: ProjectType; domain: string | null }>;
  features: { websites; visitors; uptime; domains; apps; invoices; reports: boolean;    // nach vorhandenen Daten
              chat: true; files: true;
              offers: boolean;                       // ab dem ersten Angebot (kein Entwurf)
              requests: boolean; issues: boolean;    // ab einem sichtbaren Projekt
              approvals: false; activity: false };   // approvals/activity folgen
  preferences: { emailNotifications: boolean; language: 'me'|'en'|'de' };
  key: { name: 'Kundenpanel'; expiresAt: null };   // Kundenschlüssel laufen nicht ab; Sperren über das Control Center
}
```

### `PATCH /me/preferences`

- Eingabe: `{ emailNotifications?: boolean; language?: 'me'|'en'|'de' }` (mindestens eines).
- Antwort: `200` mit `{ emailNotifications, language }`.

### `GET /overview`

```ts
{
  asOf: string;
  status: 'ok' | 'warning' | 'down';   // down = eine Website nicht erreichbar · warning = Domain/SSL läuft in ≤ 14 Tagen ab
  websites: { total: number; up: number; down: Array<{ name: string; since: string | null }> };
  uptime30dPercent: number | null;
  visitors: { today: number; last7Days: number; previous7Days: number; last30Days: number; euExcluded: boolean } | null;  // UTC-Tage, stündlich aktualisiert
  invoices: { openCount: number; openCents: number; overdueCount: number; currency: string } | null;   // null = noch keine Rechnung
  nextExpiry: { kind: 'domain' | 'ssl'; name: string; date: string; days: number } | null;
  nextMaintenance: { project: string; title: string | null; startsAt: string } | null;
  chat: { unread: number };            // ungelesene Nachrichten von ApexStack
  offers: { openCount: number };       // gesendet und noch gültig – wartet auf den Kunden
  requests: { openCount: number };     // Anfragen im Stand offered
  issues: { openCount: number };       // Meldungen im Stand reported oder in_progress
}
```

`approvals` kommt mit den Freigaben dazu.

### `GET /projects`

```ts
{ items: Array<{
    id: string; name: string; type: ProjectType; domain: string | null;
    customerName: string | null;     // „Name im Panel“ (Leo pflegt ihn), null = name nehmen
    internal: boolean;               // interne App (wird nicht veröffentlicht), Schalter am Projekt
    liveUrl: string | null;          // Website: https://<domain> · App: Store-Link, sobald veröffentlicht
    stage: 'planning' | 'development' | 'live' | 'paused';
    progressPercent: number | null;
    nextStep: { text: string; waitingFor: 'customer' | 'apexstack'; dueDate: string | null } | null;
    updatedAt: string;
  }> }
```

### `GET /websites`

```ts
{ items: Array<{ projectId; name; domain: string; url: string; status: 'up'|'down'|'unknown'; downSince: string | null;
    uptime30dPercent: number | null; avgLatencyMs: number | null;
    visits7d: number | null;        // null = keine Besucherzählung (≠ 0)
    speed: { performance: number | null; seo: number | null; measuredAt: string } | null }> }
```

### `GET /uptime?days=30`

`days` 7–90, Standard 30.

```ts
{ days: number;
  monitors: Array<{ id; name; url; uptimePercent: number | null; avgLatencyMs: number | null; daily: Array<{ day: string; uptimePercent: number | null }>;
    projectId: string;                       // zu welchem Projekt der Monitor gehört
    kind: 'website' | 'system' }>;           // website = Projekt vom Typ website/web_app, sonst system (API, Datenbank, Server)
  incidents: Array<{ monitor: string; startedAt: string; endedAt: string | null; minutes: number | null }> }   // neueste zuerst, max. 200
```

### `GET /visitors?days=30`

`days` 7–180.

```ts
{ days: number;
  sites: Array<{ siteId: string; host: string; projectId: string | null; euExcluded: boolean;
    totals: { visits; pageViews; visitsPrev; pageViewsPrev: number };
    daily: Array<{ day: string; visits: number; pageViews: number }> }> }   // UTC-Tage, lückenlos
```

### `GET /visitors/:siteId`

Details der letzten 7 Tage.

```ts
{ siteId; host; euExcluded: boolean; period: { from: string; to: string } | null; visits: number; pageViews: number;
  topPages; countries; referrers; devices; browsers: Array<{ name: string; count: number }>;   // referrer "" = direkt
  loadTimeMs: { p50: number | null; p75: number | null }; updatedAt: string | null }
```

### `GET /visitors/today`

Heute bis jetzt, verglichen mit gestern bis zur gleichen Uhrzeit (Montenegro-Zeit). Die Zahlen kommen live von Cloudflare und werden 5 Minuten zwischengespeichert.

```ts
{ date: string | null; until: string | null /* "20:00" */; source: 'live' | 'stored'; total: number; totalBefore: number;
  sites: Array<{ siteId; host; visits; pageViews; visitsBefore: number; euExcluded: boolean }> }
```

### `GET /domains`

```ts
{ items: Array<{ name: string; expiresAt: string | null; sslValidTo: string | null; daysLeft: number | null }> }
```

### `GET /maintenance`

Geplante Wartungen und die der letzten 90 Tage.

```ts
{ upcoming: Array<{ project; title: string | null; status: 'scheduled'|'active'; startsAt: string; endsAt: string | null }>;
  past:     Array<{ project; title: string | null; status: 'completed'|'failed'; startsAt: string; endsAt: string | null }> }
```

### `GET /apps`

```ts
{ items: Array<{ appId; projectId; name; platform: 'ios'|'android';
    version: string | null;          // Version im Store (gesäubert, z. B. "1.0.0" statt "16 (1.0.0)")
    published: boolean;
    rating: number | null /* Ø 12 Monate */; ratingCount: number; storeUrl: string | null;
    group: string | null;            // gemeinsamer Name für iOS + Android, z. B. "Go4Y Driver"
    distribution: 'store' | 'internal';   // internal = wird nicht veröffentlicht (Schalter am Projekt), Panel zeigt keinen Store-Weg
    store: {
      state: 'development' | 'testing' | 'in_review' | 'approved' | 'rejected' | 'live' | 'removed';
      since: string | null;          // seit wann in diesem Zustand; null = unbekannt (vor dem ersten Abgleich)
      version: string | null;        // Version, um die es geht (bei einem Update die NEUE)
      releaseAt: string | null;      // nur bei approved mit geplanter Veröffentlichung (App Store SCHEDULED)
      liveVersion: string | null;    // gerade im Store; null = noch nie veröffentlicht
      liveSince: string | null;
    };
    downloads: { last30Days: number; previous30Days: number; total: null } | null;   // null = keine Berichte (Google Play, Vendor-Nummer fehlt)
    activeDevices: null;             // kommt später als { last7Days; last30Days }
    latestReviews: Array<{ rating: 1|2|3|4|5; title: string | null; text: string | null; date: string;
                           version: string | null; country: string | null }>;   // höchstens 3, neueste zuerst, ohne Verfasser
  }> }
```

**Zuordnung `store.state`:**

| `state` | App Store (`latest_version_state`, Review-Einreichung, TestFlight) | Google Play (Releases je Track) |
|---|---|---|
| `development` | `PREPARE_FOR_SUBMISSION`, `DEVELOPER_REJECTED`, `READY_FOR_REVIEW`, keine Version; TestFlight nur „hochgeladen“ | nur Entwürfe (`draft`) |
| `testing` | wie `development`, aber TestFlight `IN_BETA_TESTING`/`BETA_APPROVED` | Test-Track (`internal`, `alpha`, `beta`, eigene) `completed`/`inProgress`, Produktion nicht |
| `in_review` | `WAITING_FOR_REVIEW`, `IN_REVIEW` (Version oder Einreichung) | – (Google meldet die Prüfung nicht über die API) |
| `approved` | `PENDING_DEVELOPER_RELEASE`, `PENDING_APPLE_RELEASE`, `PROCESSING_FOR_DISTRIBUTION`, `ACCEPTED` | Produktion `inProgress` (gestaffelt < 100 %) oder `halted` |
| `rejected` | `REJECTED`, `METADATA_REJECTED`, `INVALID_BINARY`, Einreichung `UNRESOLVED_ISSUES` | – |
| `live` | `READY_FOR_DISTRIBUTION`/`READY_FOR_SALE` (neueste Version) | Produktion `completed` |
| `removed` | `REMOVED_FROM_SALE`, `DEVELOPER_REMOVED_FROM_SALE` | – |

Bei einem Update gilt der Zustand der neuen Version: z. B. live 1.4.4, 1.4.5 in Prüfung →
`state: 'in_review', version: '1.4.5', liveVersion: '1.4.4'`. Produktions-Entwürfe bei Google Play zählen nicht.

### `GET /apps/usage?days=30`

`days` 7–180, Standard 30. Tage ohne Bericht zählen als 0. `downloads: null` heißt: für diese App gibt es keine Berichte.

```ts
{ days: number;
  apps: Array<{ appId; name; platform: 'ios'|'android';
    daily: Array<{ day: string; downloads: number | null; activeDevices: null }> }> }   // ältester Tag zuerst, ohne heute
```

`/activity` (Zahlen aus Go4Y/FishHouse/MasterLift) kommt später.

### `GET /invoices`

Rechnungen ohne Entwürfe. Das PDF holt man über `GET /invoices/:number/pdf`.

```ts
{ items: Array<{ number; issueDate: string; dueDate: string; status: 'open'|'partially_paid'|'paid'|'overdue'|'cancelled';
    totalCents: number; paidCents: number; currency: string; project: string | null }> }
```

### Monatsberichte

- **`GET /reports`** → `{ months: string[] }`. Laufender Monat zurück bis zum Kundenbeginn, höchstens 25 Einträge.
- **`GET /reports/:month`** → Bericht als JSON, nur sichtbare Projekte, ohne Fehlertexte, `customer: { number, name, language }`.
- **`GET /reports/:month/pdf?lang=me|en|de`** → derselbe Bericht als PDF.

---

### 3a. Chat (ein Gespräch je Kunde)

```ts
interface ChatMessage {
  id: string;            // fortlaufende Zahl als Text – Reihenfolge und Zeiger für before/after
  at: string;
  from: 'customer' | 'apexstack';
  authorName: string;    // Panel-Benutzer bzw. Vorname bei ApexStack („Leo“)
  text: string;          // höchstens 4000 Zeichen, Zeilenumbrüche erlaubt; leer, wenn nur Dateien
  attachments: Array<{ fileId: string; name: string; sizeBytes: number; mime: string }>;
}
```

- **`GET /chat/messages?before=<id>&limit=50`**
  - Antwort: `{ items: ChatMessage[]; hasMore: boolean }`.
  - **Neueste zuerst**; ältere über `before`. `limit` 1–100.
- **`GET /chat/updates?after=<id>`**
  - Antwort: `{ items: ChatMessage[]; unread: number; readUpTo: string | null }`.
  - `items`: Nachrichten nach `after`, **älteste zuerst**, höchstens 100. Ohne `after` kommen die letzten 100.
  - `unread`: Nachrichten von ApexStack, die noch ungelesen sind.
  - `readUpTo`: höchste ID einer Kunden-Nachricht, die ApexStack gelesen hat.
  - Abfragen alle 5 s bei offenem Chat, sonst alle 60 s.
- **`POST /chat/messages`** mit `{ text: string; fileIds?: string[] }` (Text oder Datei, höchstens 10 Dateien) → `201` mit der Nachricht.
  - Dateien vorher mit `POST /files` hochladen. Fremde oder unbekannte Datei-IDs ergeben `400`.
  - Leo bekommt eine Mitteilung (Push, sobald auf seinem Handy eingerichtet).
- **`POST /chat/read`** mit `{ upTo: string }` → `204`. Markiert Nachrichten von ApexStack bis einschließlich `upTo` als gelesen.
- **E-Mail an den Kunden:**
  - Auslöser: Eine Antwort von ApexStack ist 10 Minuten lang ungelesen, und `emailNotifications` ist an.
  - Inhalt: ein Hinweis mit Link auf `PORTAL_URL`, **ohne** Nachrichtentext.
  - Häufigkeit: einmal je Antwort, verschickt vom Control Center.

### 3b. Dateien

```ts
interface PortalFile {
  id: string; name: string; sizeBytes: number; mime: string;
  uploadedAt: string; uploadedBy: 'customer' | 'apexstack'; uploaderName: string;
  projectId: string | null;
  category: 'material' | 'design' | 'document' | 'other';
}
```

- **`GET /files?projectId=<id>`** → `{ items: PortalFile[] }`, neueste zuerst.
- **`POST /files`** (`multipart/form-data`) → `201` mit `PortalFile`.
  - Felder: `file` (genau eine Datei), optional `projectId` (ein im Panel sichtbares Projekt) und `category`.
  - Standard für `category`: `material`.
  - Erlaubt: jpg, jpeg, png, webp, heic, heif, svg, pdf, docx, xlsx, txt, zip. Die Endung muss zum Inhalt passen.
  - Der Dateiname wird bereinigt (keine Pfade, keine Steuerzeichen, höchstens 150 Zeichen).
  - Fehler: `413 too_large`, `415 unsupported_type`, `400` bei fremdem Projekt.
- **`GET /files/:id/download`**
  - Antwort: Datei mit `content-disposition: attachment`, `x-content-type-options: nosniff`.
  - Nur Dateien dieses Kunden, sonst `404`.
- Löschen durch den Kunden gibt es nicht.
- Leo sieht und lädt Dateien in der App unter Kunde → „Kundenpanel“ → „Dateien“ bzw. als Anhang im Chat. Diese Dateien haben `uploadedBy: 'apexstack'`.

### 3c. Passwort-Mail (Dienstschlüssel `cps_…`)

**`POST /users/password-reset-mail`** mit `{ userId: string; link: string }` → `204`

- Der Link muss mit `PORTAL_URL` beginnen (`https://portal.apexstackstudio.com/…`), sonst `400`.
- Nur für aktive Panel-Benutzer, sonst `404`.
- Höchstens 3 je Benutzer und Stunde (`429`).
- Die Mail geht in der Sprache des Benutzers raus: „Link ist 60 Minuten gültig“, unterschrieben mit „Leo“.
- Den Token im Link erzeugt und prüft das Panel.

### 3d. Angebote (Ponude)

```ts
interface PortalOffer {
  number: string;                 // z. B. "P-2026-0012"
  date: string;                   // JJJJ-MM-TT
  validUntil: string | null;
  status: 'sent' | 'accepted' | 'declined' | 'expired';
  totalCents: number; currency: string;
  project: string | null; title: string | null;
  acceptedAt: string | null; acceptedBy: string | null;
  requestId: string | null;       // Angebot zu einer Anfrage aus „Dodaci“
  invoiceNumber: string | null;   // Rechnung, sobald Leo sie bestätigt hat („Račun potvrdi“); bis dahin null
  gift: boolean;                  // neu: Geschenk („Poklon“) – totalCents ist 0, nie eine Rechnung (0f)
  valueCents: number | null;      // neu: nur bei Geschenken, regulärer Wert zum Durchstreichen; sonst null
}
```

- **`GET /offers`** → `{ items: PortalOffer[] }`, neueste zuerst, ohne Entwürfe.
- **`GET /offers/:number/pdf`** → `application/pdf` (Download). Entwürfe und fremde Angebote → `404`.
- **`POST /offers/:number/accept`** mit `{}` → `200` mit dem Angebot im Stand `accepted` und `invoiceNumber: null`.
  - `409 conflict`, wenn das Angebot nicht mehr im Stand `sent` ist oder `validUntil` vorbei ist.
  - Erstellt **keine** Rechnung (0e, Punkt 1). Die entsteht, wenn Leo sie bestätigt; dann steht sie in `GET /invoices` und unter
    `GET /invoices/:number/pdf`, und das Angebot trägt `invoiceNumber`.
  - Push an Leo („Rechnung bestätigen“), Eintrag im Verlauf des Kunden.
  - Bei einem Geschenk (`gift: true`) entsteht nie eine Rechnung; die Push sagt Leo nur, dass er anfangen kann (0f).
  - Ablehnen läuft über den Chat; dafür gibt es keinen Endpunkt.

### 3e. Zahtjevi (Zusätze und Änderungen anfragen)

```ts
interface PortalRequest {
  id: string;                                       // UUID
  ref: string;                                      // neu: „Z-2026-0007“ (Kennung für Kunde, Leo und Claude)
  projectId: string; project: string;
  items: Array<{ code: string; title: string }>;
  note: string | null;
  files: Array<{ fileId: string; name: string }>;
  status: 'sent' | 'offered' | 'accepted' | 'declined' | 'closed';
  createdAt: string; createdBy: string;
  offerNumber: string | null;                       // nur wenn ein Angebot vorliegt (kein Entwurf)
  gift: boolean;                                    // kostenlos: Geschenk-Angebot (0f) ODER ohne Angebot kostenlos angenommen (0g, offerNumber null)
  invoiceNumber: string | null;                     // erst nach Leos Bestätigung, auch im Stand accepted bis dahin null; bei Geschenken immer null
  reply: string | null;                             // Antwort von ApexStack bei einer Ablehnung
  work: 'open' | 'in_progress' | 'done' | null;     // neu: Arbeitsstand, nur im Stand accepted (sonst null)
  messages: Array<{ id: string; at: string; from: 'customer' | 'apexstack'; authorName: string; text: string }>;  // Gespräch (0h)
  canMessage: boolean;                              // Kunde kann im Gespräch antworten (0h)
}
```

- **`GET /requests`** → `{ items: PortalRequest[] }`, neueste zuerst.
- **`POST /requests`** mit `{ projectId, items: [{ code, title }], note?, fileIds? }` → `201` mit der Anfrage im Stand `sent`.
  - `projectId`: ein im Panel sichtbares Projekt dieses Kunden, sonst `404 not_found`.
  - `items`: 1 bis 8 Einträge; `code` passt auf `^[a-z0-9-]{2,40}$`; `title` 1 bis 120 Zeichen.
  - `note`: höchstens 2000 Zeichen, darf fehlen. Ob ein Text Pflicht ist (z. B. bei `site-change`), prüft das Panel.
  - `fileIds`: höchstens 10, alle vom selben Kunden, sonst `404 not_found`.
  - Sonst `400 validation_failed` mit `details.fields`, z. B. `items.0.code`.
  - Push an Leo.
- **`POST /requests/:id/withdraw`** mit `{}` → `200` mit der Anfrage im Stand `closed`.
  - `409 conflict`, wenn sie nicht mehr im Stand `sent` ist. Fremde oder unbekannte Kennung → `404`.
- **`POST /requests/:id/messages`** mit `{ text }` (1–2000 Zeichen) → `201` mit der Anfrage. Nur bei `canMessage`, sonst `409` (0h).

### 3f. Greške (Fehler melden)

```ts
interface PortalIssue {
  id: string;                                       // UUID
  ref: string;                                      // neu: „G-2026-0031“
  projectId: string; project: string;
  title: string; description: string; where: string | null;
  severity: 'blocking' | 'annoying' | 'minor';
  files: Array<{ fileId: string; name: string }>;
  status: 'reported' | 'in_progress' | 'resolved' | 'rejected';
  createdAt: string; createdBy: string;
  updatedAt: string;                                // letzte Änderung des Stands (neue Meldung: = createdAt)
  resolvedAt: string | null;                        // nur im Stand resolved
  reply: string | null;                             // Antwort von ApexStack zum aktuellen Stand
  messages: Array<{ id: string; at: string; from: 'customer' | 'apexstack'; authorName: string; text: string }>;  // Gespräch (0h)
  canMessage: boolean;                              // Kunde kann im Gespräch antworten (0h)
}
```

- **`GET /issues`** → `{ items: PortalIssue[] }`. Offene (`reported`, `in_progress`) zuerst, dann neueste zuerst.
- **`POST /issues`** mit `{ projectId, title, description, where?, severity, fileIds? }` → `201` mit der Meldung im Stand `reported`.
  - `title` 3–120 Zeichen, `description` 10–4000, `where` höchstens 300 (darf fehlen), `severity` einer der drei Werte.
  - `projectId` und `fileIds` wie bei den Anfragen: fremd oder unbekannt → `404 not_found`.
  - Sonst `400 validation_failed` mit `details.fields`.
  - Push an Leo, bei `blocking` als Warnung.
- **`POST /issues/:id/reopen`** mit `{ comment }` (Pflicht, 5–1000 Zeichen) → `200` mit der Meldung wieder im Stand `reported`.
  - Geht nur aus `resolved` oder `rejected`, sonst `409 conflict`. Fremde oder unbekannte Kennung → `404`.
  - `resolvedAt` und `reply` werden geleert, `updatedAt` neu gesetzt. Die alte Antwort und der Kommentar bleiben im Verlauf im
    Control Center.
  - Push an Leo.
- **`POST /issues/:id/messages`** mit `{ text }` (1–2000 Zeichen) → `201` mit der Meldung. Nur bei `canMessage`, sonst `409` (0h).
- **Stand-Wechsel durch Leo:**
  - `reported` → `in_progress`
  - `reported` oder `in_progress` → `resolved` (setzt `resolvedAt`)
  - `reported` oder `in_progress` → `rejected` (nur mit Antwort)
  - Jede Änderung setzt `updatedAt`. Schreibt Leo keine Antwort, ist `reply` `null`.
  - Der Kunde bekommt bei jedem Wechsel eine E-Mail (siehe 0d, Punkt 8).
- Aus einer Fehlermeldung entsteht nie ein Angebot oder eine Rechnung.

---

## 4. Im Control Center (für Leo)

- **Kunde → Reiter „Kundenpanel“:**
  - Liste der Zugänge mit Stand eingeladen / registriert / gesperrt und „zuletzt aktiv“.
  - Aktionen: **Einladen** (mit oder ohne E-Mail), **Link kopieren/teilen**, **Erneut senden** (neuer Link), **Sperren/Entsperren**.
- **Kunde → Reiter „Chat“:**
  - das Gespräch mit Gelesen-Anzeige, Antwortfeld und Dateianhang
  - Öffnen markiert die Kunden-Nachrichten als gelesen
- **Nachrichten** (eigener Menüpunkt): alle Gespräche, neueste zuerst, mit Zähler „neu“.
- **Anfragen** (eigener Menüpunkt, mit Zähler in der Seitenleiste):
  - Reiter Neu / **Rechnung bestätigen** / Angebot offen / Erledigt / Alle. Der Zähler in der Seitenleiste zählt neue Anfragen und
    Rechnungen, die auf Bestätigung warten.
  - Je Anfrage: Kennung `Z-…`, Kunde, Projekt, Zusätze (Titel und Kennung), Text, Anhänge zum Herunterladen, Datum, wer sie geschickt hat.
  - **„Angebot senden“** (Titel vorbelegt, Betrag, gültig bis) legt ein Angebot mit einer Position im Stand „gesendet“ an und
    verknüpft es. Dafür braucht man die Finanz-Berechtigung. Mit **„Als Geschenk (Poklon)“** wird der Betrag zum Wert, und der
    Kunde zahlt nichts (0f).
  - **„Ablehnen“** mit Pflicht-Antwort.
  - **„Kostenlos annehmen“** mit freiwilliger Antwort: ohne Angebot, ohne Rechnung (0g). Bei eigener Ablehnung ohne Angebot als
    „Doch kostenlos annehmen“.
  - **„Račun potvrdi“** bei angenommenen Angeboten ohne Rechnung: Fenster mit Positionen und Summe, Bestätigen stellt die Rechnung
    aus und benachrichtigt den Kunden (Finanz-Berechtigung). Dasselbe auf der Seite des Angebots.
  - **„Arbeit“** (offen / in Arbeit / erledigt) bei angenommenen Anfragen.
  - **„Gespräch“** (Fassung 12): Nachrichten mit dem Kunden zum Ticket, Einträge von Claude markiert; Leo antwortet dort als
    „ApexStack“, solange das Ticket offen ist. Dasselbe bei den Fehlermeldungen.
  - **Interne Notizen** (sieht nur Leo), auch von Claude; Einträge von Claude sind markiert.
  - Links zum Angebot und zur Rechnung.
- **Fehlermeldungen** (eigener Menüpunkt, Zähler rot, solange eine Meldung „Blokira rad“ offen ist):
  - Reiter Offen / Erledigt / Alle. „Blokira rad“ steht oben und ist rot markiert.
  - Stand setzen: **U radu**, **Riješeno**, **Nije greška** (Antwort Pflicht), jeweils mit optionaler Antwort.
  - Verlauf: Meldung, Stand-Wechsel mit Antworten, „Još ne radi“ mit Kommentar. Stand-Wechsel durch Claude sind markiert.
  - Kennung `G-…` und **interne Notizen** wie bei den Anfragen.
- **Einstellungen → Sicherheit → „Claude-Zugang (Ticket-Brücke)“:** Schlüssel erzeugen (optional nur für einen Kunden), einmal
  anzeigen, widerrufen; „zuletzt benutzt“ mit Adresse.
- **Kunde → „Kundenpanel“ → „Dateien“:** Liste, Hochladen, Herunterladen.
- **Projekt → Karte „Kundenpanel“:**
  - **Im Kundenpanel zeigen** (aus = internes Projekt)
  - **Fortschritt %**
  - **Nächster Schritt** (Text in Kundensprache), **Am Zug** (Kunde/ApexStack), **Bis**
  - **Name im Panel** (→ `customerName`; bei Apps gleicher Name für iOS und Android = eine App im Panel)
  - **Interne App (wird nicht veröffentlicht)**, nur bei Apps (→ `internal` bzw. `distribution: 'internal'`)

---

## 5. Was noch kommt (Reihenfolge der Vorgabe)

| Schritt | Inhalt | Stand |
|---|---|---|
| 1 | Dienstschlüssel, Einladungen, `/me` mit `user`, `features`, `preferences` | ✅ gebaut |
| 2 | lesende Endpunkte + `/projects` | ✅ gebaut |
| 3 | Chat (Nachrichten, Gelesen-Stand, Push an Leo, E-Mail an Kunden), Passwort-Mail, `Idempotency-Key` | ✅ gebaut |
| 4 | Dateien | ✅ gebaut |
| 4 | Angebote annehmen | ✅ auf dem Server |
| 6/14 | Rechnung erst nach „Račun potvrdi“ (Fassung 7), `ref`, `work` | ✅ auf dem Server |
| 4 | Freigaben | offen |
| 14 | Zahtjevi | ✅ auf dem Server |
| 15 | Greške | ✅ auf dem Server |
| 16 | Ticket-Brücke für Claude (`/api/agent/v1`) | ✅ auf dem Server |
| – | Geschenk-Angebote „Poklon“ (`gift`, `valueCents`, 0f) | ✅ auf dem Server |
| 14.8 b | „Besplatno prihvati“ (0g) | ✅ auf dem Server |
| 16.3 | Gespräch zum Ticket: Claude, Leo und Kunde schreiben in der Karte (0h) | ✅ gebaut, noch nicht auf dem Server; Anzeige im Panel fehlt noch |
| 13 | Store-Weg, Gruppe, Bewertungen, `projectId`/`kind`, `customerName`, Downloads App Store, `/apps/usage` | ✅ auf dem Server. Downloads erst mit Vendor-Nummer. |
| 13.5 | interne Apps (`internal`, `distribution`) | ✅ gebaut |
| 13 | Downloads Google Play | offen. Braucht Bucket-Adresse und Berechtigung in der Play Console. |
| 5 | aktive Geräte, `/activity` aus Go4Y/FishHouse/MasterLift | offen. Braucht Lesezugang zu den Kunden-Datenbanken, nur mit Leos Zustimmung je System. |

---

## 6. Einrichten auf dem Server (nach dem Deploy, macht Leo bzw. die CC-Sitzung mit seiner Freigabe)

```bash
# Dienstschlüssel erzeugen und direkt in die Panel-Konfiguration schreiben (wird nirgends angezeigt)
ssh root@45.93.250.166 "cd /opt/apex-control-center/infra && docker compose exec -T server node dist/cli.js portal-service-key >> /etc/apex-portal/env && chmod 600 /etc/apex-portal/env"
```

Danach im Panel `APEX_CC_URL=http://127.0.0.1:4100/api/portal/v1` setzen und das Panel neu starten.
Die Karte „Kundenpanel“ im Control Center zeigt dann keinen Hinweis „nicht verbunden“ mehr.

**Testkunde** – auf dem Server derzeit **keiner** (Leo, 24.11.2026, siehe 0g Punkt 6). Nur falls Leo ihn wieder möchte
(„Test d.o.o.“ mit Beispieldaten in allen Ständen, siehe 0d Punkt 14, 0e Punkt 3, 0f Punkt 7 und 0g Punkt 5), nach dem Deploy und nur mit
Leos Zustimmung. Ist er schon da, ergänzt der Befehl nur, was neu dazugekommen ist:

```bash
ssh root@45.93.250.166 "cd /opt/apex-control-center/infra && docker compose exec -T server node dist/cli.js portal-test-data"
```

Danach lädt Leo den Panel-Zugang für „Test d.o.o.“ im Control Center ein (Kunde → Kundenpanel → Einladen).

---

## 7. Ticket-Brücke für Claude: `/api/agent/v1` (Vorgabe Abschnitt 16)

Kein Teil der Kunden-Schnittstelle. Aufrufer ist **Claude Code auf Leos Mac**, nur wenn Leo es in einem Gespräch anstößt.

| | |
|---|---|
| Basis-Adresse | **`https://apex-root.tail65c0b4.ts.net/api/agent/v1`**, nur im Tailnet erreichbar |
| Schlüssel | `cag_…` aus **Einstellungen → Sicherheit → „Claude-Zugang (Ticket-Brücke)“**. Liegt im Schlüsselbund des Macs, Dienst `apex-cc-agent`. Header `Authorization: Bearer <schlüssel>`. |
| Rechte (fest) | Tickets lesen samt Anhängen, interne Notiz schreiben, Stand von Fehlermeldungen setzen, Arbeitsstand angenommener Anfragen setzen, **im Gespräch zum Ticket antworten** (`tickets.reply`, Fassung 12). **Keine** Angebote, Preise, Beträge, Rechnungen, Stammdaten über Name und Projekt hinaus, kein allgemeiner Kunden-Chat, kein Löschen, keine Benutzer. |
| Begrenzung | optional auf einen Kunden (dann sind alle anderen Tickets `404`) |
| Format, Fehler | wie in Abschnitt 1. Zusätzlich `403 forbidden`, wenn eine Aktion zu dieser Art Ticket nicht passt. |
| Grenzen | lesen 120, schreiben 30 Aufrufe pro Minute und Schlüssel |
| `Idempotency-Key` | bei allen `POST`, wie in Abschnitt 1, je Schlüssel |

Schlüssel lesen, ohne dass er in der Shell-Historie oder einer Datei landet, zum Beispiel:

```bash
curl -s -H "Authorization: Bearer $(security find-generic-password -s apex-cc-agent -w)" https://apex-root.tail65c0b4.ts.net/api/agent/v1/tickets
```

### Typen

```ts
interface AgentTicketRow {
  ref: string;                                      // "Z-2026-0007" | "G-2026-0031"
  kind: 'request' | 'issue';
  customer: { id: string; name: string };
  project: { id: string; name: string; type: string };   // type wie in /projects; name = „Name im Panel“, sonst Projektname
  title: string;                                    // Anfrage: Titel der Zusätze mit „, “; Meldung: ihr Titel
  status: string;                                   // Stände aus 3e bzw. 3f
  severity: 'blocking' | 'annoying' | 'minor' | null;    // nur Meldungen
  work: 'open' | 'in_progress' | 'done' | null;     // nur Anfragen im Stand accepted
  createdAt: string; updatedAt: string;
}

interface AgentTicket extends AgentTicketRow {
  id: string;                                       // UUID (für Claude nicht nötig, Adressen nehmen die ref)
  createdBy: string;                                // Name des Panel-Benutzers
  files: Array<{ fileId: string; name: string; sizeBytes: number; mime: string }>;
  reply: string | null;                             // aktuelle Antwort an den Kunden
  items: Array<{ code: string; title: string }> | null;  // nur Anfrage
  note: string | null;                              // nur Anfrage: Text des Kunden
  offerNumber: string | null; invoiceNumber: string | null;   // nur Anfrage, ohne Beträge
  description: string | null; where: string | null; resolvedAt: string | null;   // nur Meldung
  history: Array<{
    at: string;
    by: 'customer' | 'apexstack' | 'agent';
    type: 'created' | 'status' | 'reply' | 'reopen' | 'note' | 'work';
    status: string | null;                          // bei work: der neue Arbeitsstand
    text: string | null;                            // created: Text des Kunden (Anfrage) · status: Antwort an den Kunden ·
                                                    // reopen: Kommentar des Kunden · note: interne Notiz ·
                                                    // reply: Nachricht im Gespräch zum Ticket (Fassung 12)
  }>;                                               // älteste zuerst
}
```

`type: 'reply'` ist eine Nachricht im Gespräch zum Ticket (Fassung 12): `by: 'customer'` vom Kunden, `by: 'agent'` von Claude,
`by: 'apexstack'` von Leo. Die Antwort zu einem Stand-Wechsel steht weiter beim Eintrag `status` in `text`.

### Endpunkte

- **`GET /me`** → `{ name, last4, customerId, rights }`. Zum Prüfen, ob der Schlüssel geht.
- **`GET /tickets?state=open|all&projectId=<uuid>`** → `{ items: AgentTicketRow[] }`.
  - `open` ist der Standard: Anfragen `sent`, `offered`, `accepted` (ohne `work: 'done'`) und Meldungen `reported`, `in_progress`.
  - Reihenfolge: offene zuerst, darunter Meldungen mit `blocking` vorn, sonst neueste zuerst.
- **`GET /tickets/:ref`** → `AgentTicket`. Groß- und Kleinschreibung der `ref` ist egal. Unbekannt oder außerhalb der Begrenzung →
  `404`, falsches Format → `400`.
- **`GET /tickets/:ref/files/:fileId`** → die Datei (Screenshots des Kunden), `content-disposition: attachment`. Nur Dateien, die
  zu diesem Ticket gehören, sonst `404`.
- **`POST /tickets/:ref/notes`** mit `{ text }` (1–4000 Zeichen) → `201` mit dem `AgentTicket`. Die interne Notiz sieht **nur Leo**,
  der Kunde nie. Keine Push.
- **`POST /tickets/:ref/status`** mit `{ status: 'in_progress' | 'resolved' | 'rejected'; reply?: string }`, **nur für Meldungen**
  → `200` mit `{ ticket: AgentTicket, mailed: number, mailFailed: number }`.
  - `reply` (höchstens 2000 Zeichen) ist die Antwort an den Kunden, bei `rejected` Pflicht (sonst `400`).
  - Übergänge wie bei Leo (3f), sonst `409 conflict`, z. B. wenn der Stand schon gesetzt ist.
  - Der Kunde bekommt die E-Mail wie bei Leo; `mailed`/`mailFailed` sagen, ob sie rausging. Er sieht die Antwort als Antwort von
    ApexStack.
  - **Leo bekommt eine Push** („Claude: G-… → Riješeno“ mit der Antwort).
  - Für eine Anfrage → `403 forbidden`. Angebot, Preis und Ablehnung bleiben bei Leo.
- **`POST /tickets/:ref/reply`** mit `{ reply }` (1–2000 Zeichen), **für Meldungen und Anfragen** (Fassung 12) → `200` mit dem
  `AgentTicket`, dazu `mailed` und `mailFailed` (Hinweis-E-Mail an den Kunden, wie bei Leo).
  - Legt die Nachricht als **ApexStack** in das Gespräch zum Ticket. Der Stand ändert sich nicht.
  - Erlaubt, solange das Ticket offen ist: Meldungen `reported`/`in_progress`; Anfragen `sent`/`offered`/`accepted` mit `work`
    nicht `done`. Sonst `409 conflict`.
  - Der Kunde sieht sie in seiner Karte als „ApexStack“ und kann dort antworten. Seine Antwort steht als `type: 'reply'`,
    `by: 'customer'` im Verlauf (`GET /tickets/:ref`).
  - **Leo bekommt eine Push** („Claude hat geantwortet: G-…“ mit dem Text).
- **`POST /tickets/:ref/work`** mit `{ work: 'open' | 'in_progress' | 'done' }`, **nur für angenommene Anfragen** → `200` mit dem
  `AgentTicket`.
  - Nicht angenommen oder gleicher Stand → `409`. Für eine Meldung → `403`.
  - Leo bekommt eine Push. Der Kunde bekommt keine E-Mail (0e, Punkt 7.2).

### Protokoll

Jede schreibende Aktion steht im Verlauf des Tickets mit `by: 'agent'` und im Aktivitätsprotokoll des Control Centers als
„Claude (Ticket-Brücke)“. Bei Leo erscheinen Claudes Einträge mit der Marke „Claude“.

