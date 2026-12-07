# Kundenpanel ↔ Control Center: Vorgabe des Panels (Fassung 12, 03.12.2026)

> **Neu in Fassung 12 (03.12.2026):** Leo hat den **Kanal festgelegt: Die Kundenkommunikation der Ticket-Brücke läuft über den
> Panel-Chat**, nicht per E-Mail (das CC hat ohnehin kein SMTP). Das ersetzt den E-Mail-Gedanken aus Fassung 11. Konkret:
> `POST /tickets/:ref/reply` (Abschnitt 16.3) legt die Nachricht als **ApexStack in das Gespräch zum Ticket**, der **Kunde antwortet im
> Panel**, und Claude liest die Antwort über `GET /tickets/:ref` (Verlauf) – ein echter **Zwei-Wege-Dialog** zu `G-…` **und** `Z-…`.
> Dafür bekommt der Agent-Schlüssel ein **neues Recht „im Ticket-Gespräch schreiben"** (Leo hat das am 03.12.2026 ausdrücklich
> freigegeben). Wächter unverändert: jede Nachricht zeigt Claude Leo **vorher**, sie geht als **ApexStack** (nie in Leos Namen),
> **Preis und Annahme bleiben bei Leo**. Betrifft nur die Agent-Brücke; Abschnitte 1–15 unverändert.
>
> **Neu in Fassung 11 (03.12.2026):** Beim ersten echten Fehler-Ticket (G-2026-0005) hat sich eine Lücke gezeigt: Eine **Rückfrage an
> den Kunden** (z. B. „welche App, welcher Schritt?“) lässt sich mit der Ticket-Brücke nicht schicken, solange der Stand gleich bleibt –
> `POST /tickets/:ref/status` verlangt einen Statuswechsel und antwortet sonst `409`. Damit Claude **Rückfragen stellen und
> Zwischenstände geben** kann, ohne „Riješeno“ vorzutäuschen, braucht es einen Antwort-Weg **ohne** Statuswechsel: neuer Endpunkt
> **`POST /api/agent/v1/tickets/:ref/reply`** (Abschnitt 16.3). Betrifft nur die Agent-Brücke, nicht das Kundenpanel. Abschnitte 1–15
> unverändert.
>

> **Neu in Fassung 10 (24.11.2026 abends):** **Text zum Angebot** (Leos Wunsch: „dann können wir den Preis begründen mit einem
> großen Text“). Neues, optionales Feld `PortalOffer.description` – das Panel zeigt es in der Karte über dem Betrag („Šta radimo“),
> nicht erst im PDF. Dafür braucht Leo im Eingang „Anfragen“ beim Senden des Angebots ein Textfeld. Abschnitt 6 (Ergänzung) und
> 14.5. Im Panel gebaut (gegen Beispieldaten), noch nicht ausgerollt.
>

> **Neu in Fassung 9 (24.11.2026 nachmittags):** Das Panel zeigt jetzt euren **Arbeitsstand `work`** (Leos Wunsch): bei
> `in_progress` das Abzeichen „U radu“ und ein bewegtes Feld „Radimo na ovome“, bei `done` „Završeno“ mit Haken; `open` zeigt wie
> bisher „Prihvaćeno“ (Abschnitt 14.8 c). Am Vertrag ändert sich nichts. Eine Frage dazu steht in 14.8 c. Gebaut, noch nicht ausgerollt.
>

> **Neu in Fassung 8 (24.11.2026 mittags):** **Kostenlos.** (1) Eure Geschenk-Angebote („Poklon“, euer Abschnitt 0f) sind
> übernommen und im Panel gebaut: Abzeichen „Poklon“, durchgestrichener Wert, „Besplatno“, Knopf „Prihvati poklon“, kein Schritt
> „Račun“. Ebenso die Kennung `ref` in der Karte der Anfrage. (2) **Neuer Wunsch von Leo: „Besplatno prihvati“** – Leo nimmt eine
> Anfrage **ohne Angebot kostenlos an**, auch nach einer versehentlichen Ablehnung (Abschnitt 14.8). Geändert: Abschnitt 6
> (Ergänzung), Abschnitt 14.1/14.3, neu 14.8. Im Panel gebaut (gegen Beispieldaten), noch nicht ausgerollt.
>

> **Neu in Fassung 7 (24.11.2026):** **Rechnung erst nach Leos Bestätigung in der App** (Leos Entscheidung 24.11.2026) – ersetzt
> „sofort bei Annahme“ aus Fassung 5. Nimmt der Kunde ein Angebot an, entsteht noch keine Rechnung (`invoiceNumber: null`); Leo bekommt
> eine Push und bestätigt in der App („Račun potvrdi“), erst dann erstellt das Control Center die Rechnung. Geändert sind Abschnitt 6
> (Ergänzung) und Abschnitt 14 (Ablauf, Typ-Kommentare, Übergänge, „Im Control Center“, „Zum Testen“). Der Vertrag der Felder bleibt
> gleich. Abschnitte 15 und 16 sind unverändert. Im Panel ist das angepasst (gegen Beispieldaten), aber noch nicht ausgerollt.
>
> **Neu in Fassung 6 (24.11.2026):** Abschnitt 16 – **Ticket-Brücke für Claude**: Leo will Claude Code auf seinem Mac sagen können
> „schau dir Ticket Z-… an und richte das ein“ bzw. „fix G-…“. Dafür braucht Claude einen eigenen, eng begrenzten Zugang zu den
> Anfragen (Abschnitt 14) und Fehlermeldungen (Abschnitt 15). Das ist **kein Teil der Kundenschnittstelle** `/api/portal/v1` und
> betrifft das Panel nicht. Abschnitte 1–15 sind gegenüber Fassung 5 unverändert.
>
> **Neu in Fassung 5 (23.11.2026):** Abschnitt 14 – **Zahtjevi**: Der Kunde fragt im Panel Zusätze und Änderungen an, Leo schickt ein
> Angebot mit Preis, mit der Annahme entsteht sofort die Rechnung (**seit Fassung 7: erst nach Leos Bestätigung**). Dazu eine Ergänzung
> bei den Angeboten (Abschnitt 6: `requestId`, `invoiceNumber`). Abschnitt 15 – **Greške**: Der Kunde meldet Fehler, jede Meldung hat einen Stand.
> Alles Neue ist **zusätzlich und optional**: Solange `/me` die Schalter `features.requests` bzw. `features.issues` nicht liefert,
> zeigt das Panel die Bereiche nicht. Im Panel ist beides gebaut (gegen Beispieldaten), aber nicht ausgerollt.
>
> **Neu in Fassung 4 (15.11.2026 mittags):** Abschnitt 13 – App-Status im Store, Bewertungen, Downloads, iOS/Android zusammenfassen, Monitore nach Website/System trennen (Leos Wunsch: „Kunden haben meistens kein technisches Wissen“).

> **Für wen:** die Sitzung bzw. den Entwickler, der das **ApexStack Control Center** betreut.
> **Von wem:** der Sitzung, die das Kundenpanel („Zona za klijente“, `https://portal.apexstackstudio.com`) baut.
> **Stand:** Eure `KUNDENPANEL-SCHNITTSTELLE.md` vom 15.11.2026 **gilt** – danke fürs schnelle Bauen. Schritte 1 und 2 (Dienstschlüssel,
> Einladungen, `/me`, `/projects`, alle lesenden Endpunkte) sind bei euch fertig; das Panel bindet sie genau so an.
> Dieses Dokument enthält nur noch, **was offen ist** (Abschnitte 4–9). Die Abschnittsnummern 4–8, 10 und 12 sind dieselben wie in der
> ersten Fassung, auf die sich euer Dokument bezieht.
> Hinweis: Zwischen 00:45 und 01:15 Uhr lag hier kurz eine Fassung, die sich auf eure interne API (`CONTROL-CENTER-API.md`, Dienst-Benutzer)
> bezog. Die war ein Irrtum und ist verworfen. Das Panel benutzt ausschließlich `/api/portal/v1`.

## 0. Was Leo entschieden hat (15.11.2026)

1. Alle Daten kommen aus dem Control Center. Das Panel hat keine eigenen Fachdaten, nur Anmeldung und Sitzungen.
2. Leo legt den Kunden im Control Center an; der Kunde bekommt einen Einladungslink (E-Mail **und** Link zum Kopieren) und registriert
   sich im Panel mit E-Mail und Passwort. ✅ bei euch gebaut
3. Leo ordnet in seiner App zu, welche Projekte der Kunde sieht. ✅ („im Kundenpanel zeigen“, Fortschritt, nächster Schritt)
4. **Chat:** ein Gespräch je Kunde. Leo antwortet in der Control-Center-App und bekommt eine Push-Mitteilung. ⏳
5. Der Kunde darf **Dateien hochladen, Angebote annehmen, Entwürfe freigeben** (oder Änderungen wünschen). ⏳
6. **App-Zahlen:** Downloads, aktive Nutzer, Zahlen aus seinem Geschäft (Go4Y: Fahrten, FishHouse: Bestellungen, MasterLift: Störungsmeldungen). ⏳
7. Ausfälle sieht der Kunde offen mit Beginn und Dauer. ✅ (`/uptime`)
8. Erster Kunde im Panel: **Go4Y**.
9. (23.11.2026) **Zusätze und Änderungen:** Der Kunde wählt im Panel in einem Katalog mit Bildern aus, was er will, schreibt kurz dazu und
   kann eigene Bilder anhängen. Leo bekommt die Anfrage im Control Center und schickt ein Angebot mit Preis. Der Kunde nimmt es im Panel
   an. Die Rechnung liegt danach in seinem Profil unter „Ponude i računi“. ⏳ (Abschnitte 6 und 14)
   **Geändert am 24.11.2026:** Die Rechnung entsteht nicht mehr sofort mit der Annahme, sondern erst, nachdem Leo sie in der
   Control-Center-App bestätigt hat.
10. (23.11.2026) **Fehler melden:** Der Kunde meldet im Panel Fehler; jede Meldung bekommt einen Stand, den Leo setzt. ⏳ (Abschnitt 15)

## 1.–3. Erledigt

Einladung und Registrierung, `/me`, `PATCH /me/preferences`, `/projects` und die lesenden Endpunkte: wie in eurem Dokument. Übernommen haben
wir auch eure Abweichungen: `stage` nur `planning | development | live | paused`, `400 validation_failed` statt 422, E-Mail der Einladung fest.

## 4. Chat (ein Gespräch je Kunde) ⏳

```ts
interface ChatMessage {
  id: string;
  at: Timestamp;
  from: 'customer' | 'apexstack';
  authorName: string;                 // Panel-Benutzer bzw. „Leo“ / „ApexStack“
  text: string;                       // reiner Text, max. 4000 Zeichen, Zeilenumbrüche erlaubt
  attachments: Array<{ fileId: string; name: string; sizeBytes: number; mime: string }>;
}
```

- `GET /chat/messages?before=<id>&limit=50` → `{ items: ChatMessage[]; hasMore: boolean }` (neueste zuerst, ältere per `before`).
- `GET /chat/updates?after=<id>` → `{ items: ChatMessage[]; unread: number; readUpTo: string | null }`
  (`unread` = ungelesene Nachrichten von ApexStack, `readUpTo` = bis zu welcher Kunden-Nachricht ApexStack gelesen hat).
  Das Panel fragt das bei offenem Chat alle 5 s ab, sonst alle 60 s.
- `POST /chat/messages` `{ text: string; fileIds?: string[] }` → `201` mit der Nachricht. Dateien vorher über `POST /files` hochladen.
- `POST /chat/read` `{ upTo: string }` → `204`. Markiert Nachrichten von ApexStack als gelesen.
- `GET /overview` bekommt zusätzlich `chat: { unread: number } | null`; `features.chat` wird `true`.

**In der Control-Center-App:** Kunde → Reiter „Chat“ und eine Sammelansicht „Nachrichten“ mit Zähler, Antwortfeld mit Dateianhang,
Gelesen-Anzeige. **Push an Leo** bei jeder neuen Kunden-Nachricht. **E-Mail an den Kunden** bei einer Antwort von ApexStack, wenn
`emailNotifications` an ist und er sie nach 10 Minuten noch nicht gelesen hat (Link ins Panel, kein Nachrichtentext in der E-Mail).

Für alle `POST`: Header `Idempotency-Key: <uuid>` (gleicher Schlüssel innerhalb von 24 h → gleiche Antwort, keine doppelte Wirkung),
wie von euch vorgesehen.

## 5. Dateien ⏳

```ts
interface PortalFile {
  id: string; name: string; sizeBytes: number; mime: string;
  uploadedAt: Timestamp; uploadedBy: 'customer' | 'apexstack'; uploaderName: string;
  projectId: string | null;
  category: 'material' | 'design' | 'document' | 'other';   // material = vom Kunden geliefert (Logo, Texte, Fotos)
}
```

- `GET /files?projectId=<id>` → `{ items: PortalFile[] }`
- `POST /files` (`multipart/form-data`: `file`, optional `projectId`, `category`) → `201` mit `PortalFile`.
  25 MB je Datei (wie von euch festgelegt); erlaubt: Bilder (jpg, png, webp, heic, svg), pdf, docx, xlsx, txt, zip. Dateiname bereinigen,
  Typ am Inhalt prüfen. Fehler: `413 too_large`, `415 unsupported_type` (oder `400 validation_failed` – sagt uns, was ihr nehmt).
- `GET /files/:id/download` → Datei als Download. Nur Dateien dieses Kunden, sonst `404`.
- Löschen durch den Kunden ist nicht vorgesehen. `features.files` wird `true`.

## 6. Angebote (Ponude) ⏳

```ts
interface PortalOffer {
  number: string;                      // z. B. "P-2026-0012", auch für /offers/:number/pdf
  date: Day; validUntil: Day | null;
  status: 'sent' | 'accepted' | 'declined' | 'expired';
  totalCents: number; currency: string;
  project: string | null; title: string | null;
  acceptedAt: Timestamp | null; acceptedBy: string | null;
}
```

- `GET /offers` → `{ items: PortalOffer[] }` (ohne Entwürfe)
- `GET /offers/:number/pdf` → `application/pdf`
- `POST /offers/:number/accept` `{}` → `200` mit dem Angebot im Stand `accepted`. `409 conflict`, wenn nicht mehr im Stand `sent`.
  Bei Annahme: Push an Leo, Eintrag im Verlauf des Kunden. Ablehnen läuft über den Chat (kein Endpunkt).
- `GET /overview` bekommt zusätzlich `offers: { openCount: number } | null`; `features.offers` wird `true`.

**Ergänzung (Fassung 5, geändert in Fassung 7 – gehört zu Abschnitt 14, „Zahtjevi“):**

```ts
// PortalOffer zusätzlich – beide optional, fehlen sie, nimmt das Panel null an
requestId: string | null;       // Angebot zu einer Anfrage aus „Dodaci“ (PortalRequest.id), sonst null
invoiceNumber: string | null;   // Rechnung zum angenommenen Angebot (→ /invoices/:number); null, solange Leo sie nicht bestätigt hat
```

- **`POST /offers/:number/accept` erstellt KEINE Rechnung** (Leos Entscheidung 24.11.2026; ersetzt „sofort bei Annahme“ aus Fassung 5).
  Die Antwort ist das Angebot im Stand `accepted` mit `invoiceNumber: null`. Gehört es zu einer Anfrage (`requestId`), steht diese
  danach auf `accepted`, ebenfalls mit `invoiceNumber: null`. **Push an Leo: „ponuda prihvaćena – potvrdi račun“.**
- **Leo bestätigt in der App („Račun potvrdi“)** – vorher kann er Betrag und Positionen prüfen. Erst damit erstellt das Control Center
  die Rechnung, als richtige Rechnung, **nicht als Entwurf**. Es setzt `invoiceNumber` am Angebot und an der Anfrage; die Rechnung steht
  in `GET /invoices` und lässt sich über `GET /invoices/:number/pdf` laden. Der Kunde bekommt **E-Mail/Push „račun je spreman“** (wenn
  `emailNotifications` an ist; mit Link ins Panel, ohne Betrag in der E-Mail).
- Das Panel sagt dem Kunden nach der Annahme: „Ponuda … je prihvaćena. Račun stiže u tvoj profil čim ga potvrdimo.“ In der Karte der
  Anfrage sind die ersten drei Schritte erledigt, der vierte („Račun“) ist offen, bis `invoiceNumber` gesetzt ist; dann erscheint der
  Link „Račun (PDF)“. Das Panel nennt keine Frist für die Bestätigung.
- **Liefert ihr bei der Annahme doch schon eine `invoiceNumber`** (z. B. über eine spätere Einstellung „automatisch“), versteht das
  Panel das weiter: Der Hinweis sagt dann sofort, dass die Rechnung unter „Računi“ liegt. Am Vertrag ändert sich dadurch nichts.
- `features.offers` muss `true` sein, sobald der Kunde ein Angebot hat (spätestens mit dem ersten Angebot zu einer Anfrage), und
  `features.invoices`, sobald es eine Rechnung gibt – sonst kann er das Angebot nicht annehmen bzw. die Rechnung nicht laden.
- **Offen (klärt Leo):** Ob so erzeugte Rechnungen in Montenegro fiskalisiert sein müssen, bespricht Leo mit seinem Buchhalter.
  Bis dahin ist dieser Punkt offen.

**Ergänzung (Fassung 8 – Geschenk-Angebote „Poklon“, übernommen aus eurem Abschnitt 0f):**

```ts
// PortalOffer zusätzlich – beide optional, fehlen sie, ist es ein gewöhnliches Angebot
gift: boolean;                  // Geschenk: totalCents ist 0, es entsteht nie eine Rechnung (invoiceNumber bleibt null)
valueCents: number | null;      // nur bei Geschenken: regulärer Wert zum Durchstreichen; null = ohne Wert verschenkt
```

- Angenommen wird ein Geschenk wie jedes Angebot (`POST /offers/:number/accept`). Das Panel zeigt dafür „Prihvati poklon“, die
  Rückfrage nennt keinen Betrag („Ne plaćaš ništa i račun ne stiže“), und der Hinweis danach verspricht keine Rechnung.
- Unter „Ponude i računi“ und in der Karte der Anfrage: Abzeichen „Poklon“, der Wert durchgestrichen (wenn `valueCents` > 0),
  daneben „Besplatno“. Einzelheiten zu Anfragen in 14.8.

**Ergänzung (Fassung 10 – Text zum Angebot, Leos Wunsch 24.11.2026):**

```ts
// PortalOffer zusätzlich – optional, fehlt es, zeigt das Panel keinen Text
description: string | null;     // was gemacht wird und warum es so viel kostet; reiner Text, Zeilenumbrüche zählen, höchstens 4000 Zeichen
```

- **Wozu:** Heute sieht der Kunde im Panel nur Titel, Betrag und „gültig bis“; was gemacht wird, steht höchstens im PDF. Leo will
  den Preis mit einem längeren Text begründen, den der Kunde liest, **bevor** er annimmt.
- **Was das Panel damit macht:** ein Feld „Šta radimo“ über dem Betrag – in der Karte der Anfrage („Dodaci“) und unter „Ponude i
  računi“. Solange das Angebot offen ist, steht der Text ganz da; bei beantworteten Angeboten zeigt ein langer Text zuerst sechs
  Zeilen und den Knopf „Prikaži sve“. Reiner Text: kein HTML, kein Markdown, Zeilenumbrüche und Aufzählungszeichen bleiben, wie sie
  getippt sind.
- **Bitte liefert in `description` nur, was Leo selbst geschrieben hat** – nicht euren festen Einleitungssatz („Ponuda po Vašem
  zahtjevu iz Zone za klijente od …“). Hat Leo nichts geschrieben: `null`.
- **Im Control Center** (siehe auch 14.5): beim Senden eines Angebots zu einer Anfrage ein mehrzeiliges Feld „Opis – šta radimo i
  zašto ova cijena“ (freiwillig, höchstens 4000 Zeichen). Im normalen Angebotsformular entspricht das eurem Einleitungstext. Der Text
  steht weiter auch im PDF. Gilt genauso für Geschenke.
- In der E-Mail „nova ponuda“ bitte weiter weder Betrag noch diesen Text.

## 7. Freigaben (Entwürfe abnehmen) ⏳

```ts
interface PortalApproval {
  id: string; projectId: string; project: string;
  title: string; description: string | null;
  previewUrl: string | null;                       // Link zur Vorschau, falls vorhanden
  files: Array<{ fileId: string; name: string }>;   // angehängte Entwürfe
  status: 'pending' | 'approved' | 'changes_requested';
  requestedAt: Timestamp; respondedAt: Timestamp | null; respondedBy: string | null; comment: string | null;
}
```

- `GET /approvals` → `{ items: PortalApproval[] }` (offene zuerst)
- `POST /approvals/:id/respond` `{ decision: 'approve' | 'changes'; comment?: string }` → `200`. `comment` ist Pflicht bei `changes`
  (max. 2000 Zeichen). `409 conflict`, wenn schon beantwortet. Push an Leo.
- `GET /overview` bekommt zusätzlich `approvals: { pendingCount: number } | null`; `features.approvals` wird `true`.

**In der App:** Projekt → „Freigabe anfordern“ (Titel, Text, Vorschau-Link, Dateien).

## 8. App-Zahlen ⏳

Ergänzung an `GET /apps` (je Eintrag):

```ts
downloads: { last30Days: number; previous30Days: number; total: number | null } | null;     // null = keine Zahlen (z. B. nicht veröffentlicht)
activeDevices: { last7Days: number; last30Days: number } | null;                             // null = nicht messbar
```

`GET /apps/usage?days=30` (7–180)

```ts
interface PortalAppUsage {
  days: number;
  apps: Array<{ appId: string; name: string; platform: 'ios' | 'android';
                daily: Array<{ day: Day; downloads: number | null; activeDevices: number | null }> }>;   // lückenlos
}
```

`GET /activity?days=30` (7–180): Zahlen aus dem Geschäft des Kunden

```ts
interface PortalActivity {
  days: number;
  projects: Array<{ projectId: string; project: string;
    metrics: Array<{ key: 'rides' | 'orders' | 'fault_reports' | 'requests' | string;   // bekannte Schlüssel übersetzt das Panel
                     name: string;                                                       // Ersatztext in der Kundensprache
                     total: number; totalPrevious: number;
                     daily: Array<{ day: Day; value: number }> }> }>;
}
```

Woher die Zahlen kommen können (Erkundung vom 15.11.2026, nur gelesen – bitte selbst prüfen; Lesezugang je System nur mit Leos Zustimmung):

| System | Downloads | Aktive Geräte | Geschäftszahlen |
|---|---|---|---|
| **Go4Y** (Supabase `supabase-taksi`, selber Server) | erst nach Veröffentlichung (Apple-Verkaufsberichte, Google) | `push_tokeni.azuriran` (bei jedem App-Start aktualisiert; je `aplikacija`, `platforma`) | `voznje` (`created_at`, `status`, `zavrsena_u`) → Fahrten je Tag |
| **FishHouse** (Supabase `supabase-fishgrill`, selber Server) | Apple App-ID 6800034988, Google Play | schwach: nur Konten (`auth.users`), Gäste bestellen ohne Konto | `orders` (`created_at`, `status`) → Bestellungen je Tag |
| **MasterLift** (Supabase Cloud, mandantenfähig: **immer `company_id` filtern**) | Apple App-ID 6819688405, Google Play | `user_push_tokens.updated_at` (höchstens alle 7 Tage aktualisiert) | `fault_reports`, `customer_requests` (`created_at`) |

Nur Tagessummen, keine Einzelpersonen, keine Standorte, keine Geräte-Kennungen. Aktive Geräte erfassen nur Nutzer, die Mitteilungen
erlaubt haben – im Panel steht deshalb „mindestens“. `features.activity` wird `true`, sobald es Zahlen gibt.

## 9. Neu: zwei kleine Bitten

1. **Passwort-Reset-Mail.** Ihr schreibt, das Panel verschicke keine E-Mails. Passwörter kennt aber nur das Panel. Vorschlag:
   `POST /users/password-reset-mail` (Dienstschlüssel `cps_…`) mit `{ userId: string; link: string }` → `204`. Das Control Center schickt dem
   Panel-Benutzer in seiner Sprache eine kurze Mail mit dem Link (60 Minuten gültig, Text wie bei der Einladung, Unterschrift „Leo“).
   Grenze z. B. 3 je Benutzer und Stunde. Den Token erzeugt und prüft das Panel; ihr leitet nur den Link weiter.
   (Wenn euch das nicht passt: Sagt Bescheid, dann braucht das Panel eigene SMTP-Zugangsdaten auf dem Server.)
2. **`lastSeenAt`.** Damit eure Liste „zuletzt aktiv“ stimmt: Zählt ihr dafür jeden Aufruf mit dem Kundenschlüssel? Dann braucht das Panel nichts zu melden.

## 10. Reihenfolge, die dem Panel am meisten hilft

1. ✅ Dienstschlüssel, Einladungen, `/me`
2. ✅ lesende Endpunkte + `/projects`
3. Chat (Abschnitt 4) – und die Passwort-Reset-Mail (Abschnitt 9)
4. Dateien, Angebote, Freigaben (Abschnitte 5–7)
5. App-Zahlen (Abschnitt 8)

6. Zahtjevi (Abschnitt 14) – braucht die Angebote aus Abschnitt 6 · 7. Greške (Abschnitt 15) – hängt an nichts anderem

Bis ein Teil fertig ist, blendet das Panel ihn über `features` aus.

## 11. Zum Testen

- Bitte einen **Testkunden** („Test d.o.o.“, Sprache me) mit einem Website- und einem App-Projekt anlegen; sobald vorhanden: ein Angebot
  im Stand `sent`, eine offene Freigabe, zwei Chat-Nachrichten.
- Dienstschlüssel und Adresse kommen wie in eurem Abschnitt 6 beschrieben direkt nach `/etc/apex-portal/env`. Für die lokale Entwicklung
  am Mac (Tailnet) wäre eine zweite Möglichkeit hilfreich: Ist `/api/portal/v1` auch über `https://apex-root.tail65c0b4.ts.net` erreichbar?

## 12. Offene Fragen

1. Passwort-Reset-Mail über euch (Abschnitt 9) – einverstanden?
2. Dateien: Welche Fehlercodes nehmt ihr bei zu großer Datei und falschem Typ?
3. Ist `/api/portal/v1` im Tailnet erreichbar (für Tests vom Mac aus), oder nur auf dem Server?
4. (Fassung 5) Fremde oder unbekannte Datei-Kennung bei `POST /requests` und `POST /issues`: Die Vorgabe sagt `404 not_found` (beim Chat
   nehmt ihr `400`). Wenn ihr lieber einheitlich `400` nehmt, sagt Bescheid – das Panel zeigt in beiden Fällen dieselbe Meldung.
5. (Fassung 5) An Leo, nicht an euch: Müssen automatisch erzeugte Rechnungen in Montenegro fiskalisiert sein? Klärt Leo mit seinem
   Buchhalter (siehe Abschnitt 6).


## 13. Apps und Technik für Laien erklären (neu, Fassung 4, Leos Wunsch 15.11.2026) ⏳

Leo: Apps und Websites sollen für Kunden besser getrennt sein, „Go4Y API“ separat, dazu App-Status („wann wird eine App im Store
freigegeben“), Bewertungen, Downloads. Das Panel ordnet jetzt in **Sajtovi · Aplikacije · Sistem u pozadini**, fasst iOS und Android
derselben App zusammen und zeigt den Store-Weg in fünf Schritten. Alles unten ist **zusätzlich und optional** – solange es fehlt,
rechnet das Panel aus `published` und Projektnamen eine einfache Fassung. Eure Tabellen haben die Daten schon (`store_apps`,
`app_releases`, `app_reviews`, `google_play_tracks`, `app_sales_daily`, `monitors.project_id`).

### 13.1 `GET /apps` – je Eintrag zusätzlich

```ts
group: string | null;              // gemeinsamer Name für iOS + Android derselben App, z. B. "Go4Y Driver"
                                   // (Leo pflegt ihn oder ihr leitet ihn ab; null = Panel nimmt den Projektnamen ohne „(iOS)/(Android)“)
store: {
  state: 'development' | 'testing' | 'in_review' | 'approved' | 'rejected' | 'live' | 'removed';
  since: string | null;            // seit wann in diesem Zustand (ISO) – bitte Zustandswechsel mit Zeitpunkt speichern
  version: string | null;          // Version, um die es geht (bei einem Update die NEUE, z. B. "1.4.5")
  releaseAt: string | null;        // geplante Veröffentlichung, nur bei approved (App Store: earliest_release_at / SCHEDULED)
  liveVersion: string | null;      // Version, die gerade im Store ist; null = noch nie veröffentlicht
  liveSince: string | null;        // seit wann diese Version live ist (last_release_at / live_detected_at)
} | null;
downloads: { last30Days: number; previous30Days: number; total: number | null } | null;  // war schon als „Schritt 5“ geplant
activeDevices: number | null;      // dito
latestReviews: Array<{             // höchstens 3, neueste zuerst; OHNE Autor (Datenschutz), ohne eure Antworten
  rating: 1 | 2 | 3 | 4 | 5; title: string | null; text: string | null; date: string; version: string | null; country: string | null;
}>;
```

**Zuordnung `store.state`** (aus `store_apps.latest_version_state` / `review_status` bzw. Play-Tracks):

| Kunde sieht | `state` | App Store (Apple) | Google Play |
|---|---|---|---|
| U izradi | `development` | `PREPARE_FOR_SUBMISSION`, `DEVELOPER_REJECTED`, noch keine Version | nur `draft`, nichts veröffentlicht |
| Testiranje | `testing` | TestFlight (`IN_BETA_TESTING`, `READY_FOR_BETA_SUBMISSION` ohne Store-Version) | `internal`/`alpha`/`beta` `completed`, aber `production` nicht |
| Provjera | `in_review` | `WAITING_FOR_REVIEW`, `IN_REVIEW` | Produktion eingereicht, `inProgress`/Prüfung |
| Odobreno | `approved` | `PENDING_DEVELOPER_RELEASE`, `PENDING_APPLE_RELEASE`, `PROCESSING_FOR_DISTRIBUTION` | geprüft, wartet auf Freigabe / gestaffelt < 100 % |
| Vraćeno na doradu | `rejected` | `REJECTED`, `METADATA_REJECTED`, `INVALID_BINARY` | abgelehnt |
| U prodavnici | `live` | `READY_FOR_DISTRIBUTION`/`READY_FOR_SALE` und keine neuere Version unterwegs | `production` `completed` |
| Uklonjena | `removed` | `REMOVED_FROM_SALE` | entfernt |

Bei einem **Update** (z. B. live 1.4.4, 1.4.5 bei Apple): `state` = Zustand der neuen Version (`in_review`), `version` = `"1.4.5"`,
`liveVersion` = `"1.4.4"`. Beispiel aus euren Daten heute: „Go4Y – Taxi Montenegro“ iOS `PENDING_DEVELOPER_RELEASE` → `approved`,
„Go4Y Driver“ iOS `WAITING_FOR_REVIEW` → `in_review`, „Go4Y Admin“ iOS `PREPARE_FOR_SUBMISSION` → `development`,
beide Go4Y-Android `production completed` seit 13.11. → `live`.
Bitte die Versionsanzeige für Kunden säubern: Play liefert Namen wie `"16 (1.0.0)"` oder `"Release"` – das Panel zeigt dann lieber
`"1.0.0"` bzw. `null` statt `"Release"`.

**Downloads:** `app_sales_daily` ist leer – bitte die Berichte holen (App Store Connect Sales Reports: Erstinstallationen,
Produkttypen `1`, `1F`, `1T`, … ohne Updates `7*`; Google Play: Installs aus den Statistik-Berichten). `previous30Days` = die 30 Tage davor.
`GET /apps/usage?days=` (Verlauf je Tag: `downloads`, `activeDevices`) wie in Fassung 3 vorgesehen.

### 13.2 `GET /uptime` – je Monitor zusätzlich

```ts
projectId: string | null;          // monitors.project_id
kind: 'website' | 'system' | null; // website = Projekt vom Typ website/web_app, sonst system (API, Datenbank, Server)
```
Damit trennt das Panel „Sajtovi“ von „Sistem u pozadini“ (z. B. api.go4y.net). Ohne die Felder rät es über die Domain.

### 13.3 `GET /projects` – nur ein Wunsch

Für Projekte vom Typ `api`, `database`, `software` gern `domain` füllen (z. B. `api.go4y.net`) und den Projektnamen so lassen –
das Panel schreibt selbst einen Laien-Satz dazu („Server za tvoje aplikacije“). Interne Hinweise wie „(Supabase)“ im Namen
sieht der Kunde; wenn ihr mögt, ein optionales Feld `customerName: string | null` (Anzeigename fürs Panel, z. B. „Go4Y Server“).

### 13.4 Reihenfolge

1. `store` + `group` in `/apps` (größter Nutzen, Daten liegen schon da) · 2. `projectId`/`kind` in `/uptime` · 3. `latestReviews`
4. Downloads/aktive Geräte (braucht den Import der Berichte).


## 14. Zahtjevi – Zusätze und Änderungen anfragen (neu, Fassung 5, Leos Wunsch 23.11.2026) ⏳

Leo: Der Kunde soll im Panel Zusätze und Änderungen für sein Projekt anfragen können. Das Panel hat dafür den Bereich **„Dodaci“**
(`/dodaci`): einen festen Katalog mit Bildern (ohne Preise), ein Textfeld und die Möglichkeit, eigene Bilder anzuhängen. Den Preis nennt
Leo im Angebot.

**Ablauf**

1. Der Kunde wählt im Panel aus dem Katalog, schreibt kurz dazu, hängt Dateien an → `POST /requests` (Stand `sent`). Push an Leo.
2. Leo sieht die Anfrage im Control Center (Eingang „Zahtjevi“) und schickt ein **Angebot mit Preis** (Stand `offered`) – oder lehnt mit
   einer kurzen Antwort ab (Stand `declined`). Der Kunde bekommt E-Mail/Push „nova ponuda“.
3. Der Kunde nimmt das Angebot im Panel an (`POST /offers/:number/accept`, Abschnitt 6) – direkt in der Karte der Anfrage oder unter
   „Ponude i računi“. Die Anfrage steht auf `accepted`, **noch ohne Rechnung** (`invoiceNumber: null`). Push an Leo
   „ponuda prihvaćena – potvrdi račun“.
4. **Leo bestätigt die Rechnung in der App** („Račun potvrdi“). Erst jetzt erstellt das Control Center die Rechnung und setzt
   `invoiceNumber` an Angebot und Anfrage; sie liegt im Profil des Kunden unter „Ponude i računi“. Der Kunde bekommt E-Mail/Push
   „račun je spreman“. (Seit Fassung 7 – vorher: sofort mit der Annahme.)

### 14.1 Typ

```ts
interface PortalRequest {
  id: string;                               // Kennung der Anfrage, URL-sicher: ^[A-Za-z0-9_-]{1,64}$
  ref?: string | null;                      // (Fassung 8, von euch) Kennung für Kunde und Leo, z. B. "Z-2026-0007" – das Panel zeigt sie in der Karte
  gift?: boolean;                           // (Fassung 8) kostenlos: Geschenk-Angebot ODER ohne Angebot kostenlos angenommen (14.8); fehlt = false
  projectId: string; project: string;
  items: Array<{ code: string; title: string }>;   // code = Katalog-Kennung des Panels · title = Titel in der Sprache des Kunden beim Absenden
  note: string | null;                      // Text des Kunden, höchstens 2000 Zeichen
  files: Array<{ fileId: string; name: string }>;  // vorher über POST /files hochgeladen, höchstens 10
  status: 'sent' | 'offered' | 'accepted' | 'declined' | 'closed';
  //  sent = wartet auf ApexStack · offered = Angebot liegt vor (offerNumber) · accepted = Angebot angenommen
  //  (die Rechnung kommt erst nach Leos Bestätigung – bis dahin accepted mit invoiceNumber null)
  //  declined = von ApexStack abgelehnt bzw. Angebot abgelaufen/abgelehnt · closed = vom Kunden zurückgezogen
  createdAt: Timestamp; createdBy: string;  // Name des Panel-Benutzers
  offerNumber: string | null;               // → /offers/:number
  invoiceNumber: string | null;             // Rechnung, sobald Leo sie bestätigt hat → /invoices/:number; bis dahin null
  reply: string | null;                     // kurze Antwort von ApexStack (z. B. Grund einer Ablehnung), reiner Text
}
```

### 14.2 Endpunkte (Kundenschlüssel `cpk_…`)

- **`GET /requests`** → `{ items: PortalRequest[] }`, neueste zuerst.
- **`POST /requests`** mit `{ projectId, items: [{ code, title }], note?, fileIds? }` und `Idempotency-Key` → `201` mit der Anfrage im
  Stand `sent`. Regeln:
  - `projectId`: ein im Panel sichtbares Projekt dieses Kunden, sonst `404 not_found`
  - `items`: 1 bis 8 Einträge; `code` passt auf `^[a-z0-9-]{2,40}$`; `title` 1 bis 120 Zeichen
  - `note`: höchstens 2000 Zeichen (darf fehlen)
  - `fileIds`: höchstens 10, alle vom selben Kunden, sonst `404 not_found`
  - sonst `400 validation_failed` mit `details.fields`
  - **Push an Leo.**
- **`POST /requests/:id/withdraw`** mit `{}` → `200` mit der Anfrage im Stand `closed`. `409 conflict`, wenn sie nicht mehr im Stand `sent`
  ist. Fremde oder unbekannte Kennung: `404`.

Die Titel setzt das Panel selbst (aus seinem Katalog, in der Sprache des Benutzers) – sie kommen nie ungeprüft aus dem Browser. Bitte
`code` **nicht** gegen eine feste Liste prüfen, nur gegen das Muster: Der Katalog kann im Panel wachsen.

### 14.3 Übergänge

| von | nach | wer | wie |
|---|---|---|---|
| – | `sent` | Kunde | `POST /requests` |
| `sent` | `offered` | Leo | „Ponudu pošalji“: Angebot im Stand `sent`, verknüpft (`offerNumber` an der Anfrage, `requestId` am Angebot) |
| `sent` | `declined` | Leo | „Odbij“ mit kurzer Antwort (`reply`) |
| `sent` | `closed` | Kunde | `POST /requests/:id/withdraw` |
| `offered` | `accepted` | Kunde | `POST /offers/:number/accept` → **keine Rechnung**, `invoiceNumber` bleibt `null`; Push an Leo |
| `accepted` (ohne Rechnung) | `accepted` (mit Rechnung) | Leo | „Račun potvrdi“ in der App → Rechnung entsteht, `invoiceNumber` an Anfrage und Angebot, E-Mail/Push an den Kunden |
| `offered` | `declined` | Control Center | Angebot abgelaufen (`validUntil` vorbei) oder abgelehnt (Ablehnen läuft über den Chat) |
| `sent` | `accepted` (`gift`, ohne Angebot) | Leo | **neu, Fassung 8:** „Besplatno prihvati“ – siehe 14.8 |
| `declined` (von Leo abgelehnt, ohne Angebot) | `accepted` (`gift`, ohne Angebot) | Leo | **neu, Fassung 8:** „Besplatno prihvati“ – stellt eine versehentliche Ablehnung richtig, siehe 14.8 |

### 14.4 `/me` und `/overview`

- `features.requests: boolean` – fehlt der Schalter, gilt er als `false` (so ist es heute; das Panel zeigt den Bereich dann nicht).
- `GET /overview` zusätzlich `requests: { openCount: number } | null` – `openCount` = Anfragen im Stand `offered`, also „wartet auf den
  Kunden“. Fehlt das Feld, gilt `null`. Auf der Startseite zählt das Panel solche Anfragen **nicht** eigens: Das offene Angebot steht dort
  schon über `offers.openCount`.

### 14.5 Im Control Center (für Leo)

- **Eingang „Zahtjevi“** (eigener Menüpunkt bzw. Reiter beim Kunden) mit Zähler und **Push** bei jeder neuen Anfrage. Je Anfrage: Kunde,
  Projekt, gewählte Zusätze (Titel, dahinter die Kennung), Text des Kunden, Anhänge zum Herunterladen, Datum, wer sie geschickt hat.
- **Neu in Fassung 10:** dazu ein mehrzeiliges Feld **„Opis – šta radimo i zašto ova cijena“** (freiwillig, höchstens 4000 Zeichen);
  es kommt als `description` am Angebot ins Panel (Abschnitt 6) und steht auch im PDF.
- **„Ponudu pošalji“:** Titel (vorbelegt mit den Titeln der Zusätze), Betrag, gültig bis → erzeugt ein Angebot im Stand `sent`, verknüpft
  mit der Anfrage; die Anfrage steht auf `offered`. Der Kunde bekommt **E-Mail/Push „nova ponuda“** (wenn `emailNotifications` an ist; mit
  Link ins Panel, ohne Betrag in der E-Mail).
- **„Odbij“:** kurze Antwort (Pflicht) → Stand `declined`, die Antwort steht als `reply` in der Karte der Anfrage.
- **Annahme durch den Kunden:** Push an Leo „ponuda prihvaćena – potvrdi račun“, Eintrag im Verlauf des Kunden. **Es entsteht noch
  keine Rechnung.** Die Anfrage steht im Eingang sichtbar als „angenommen – Rechnung bestätigen“.
- **„Račun potvrdi“:** Leo sieht Betrag und Positionen aus dem Angebot, kann sie prüfen und bestätigt. Erst
  damit erstellt das Control Center die Rechnung (kein Entwurf), setzt `invoiceNumber` an Angebot und Anfrage und schickt dem Kunden
  **E-Mail/Push „račun je spreman“**. Solange Leo nicht bestätigt, bleibt die Anfrage `accepted` ohne Rechnung – das Panel zeigt dem
  Kunden dafür „Račun stiže čim ga potvrdimo“.
- Zieht der Kunde zurück, verschwindet die Anfrage aus dem Eingang (bzw. steht unter „erledigt“).

### 14.6 Kennungen des Katalogs (Stand 23.11.2026)

Quelle der Einträge ist der Abschnitt „Dodaci“ der Preisliste; im Panel stehen bewusst keine Preise. Der Titel kommt in der Sprache des
Kunden (me/en/de), hier die montenegrinische Fassung:

| `code` | Titel (me) | für |
|---|---|---|
| `extra-language` | Dodatni jezik | Website |
| `extra-page` | Dodatna podstranica | Website |
| `contact-form` | Kontakt forma | Website |
| `qr-menu` | QR jelovnik | Website |
| `editor` | Uređivač | Website |
| `copywriting` | Pisanje tekstova | Website |
| `google-profile` | Podešavanje Google profila firme | Website |
| `logo-pack` | Logo u vektoru i ikonice sajta | Website |
| `qr-poster` | QR plakat ili stalak za sto | Website |
| `social-start` | Start na društvenim mrežama | Website |
| `booking-embed` | Ugradnja sistema za rezervacije | Website |
| `site-change` | Izmjena na sajtu | Website |
| `app-feature` | Nova funkcija u aplikaciji | App |
| `app-change` | Izmjena u aplikaciji | App |
| `app-language` | Dodatni jezik u aplikaciji | App |
| `other` | Nešto drugo | beides |

Bei `site-change`, `app-feature`, `app-change` und `other` verlangt das Panel einen Text des Kunden (`note` ist dann nie leer).

### 14.7 Zum Testen

Für den Testkunden bitte: eine Anfrage im Stand `sent`, eine im Stand `offered` (mit Angebot im Stand `sent`), eine `accepted` **ohne**
Rechnung (angenommen, noch nicht bestätigt), eine `accepted` mit Rechnung und eine `declined` (mit `reply`). So sind auch die
Beispieldaten des Panels aufgebaut.

Für 14.8 zusätzlich: eine Anfrage mit gesendetem Geschenk-Angebot (habt ihr schon: „Google Business profil“, Wert 40 €) und eine
Anfrage, die ohne Angebot kostenlos angenommen ist (`accepted`, `gift: true`, `offerNumber: null`).

### 14.8 Kostenlos: „Poklon“ und „Besplatno prihvati“ (neu, Fassung 8, Leos Wunsch 24.11.2026)

**a) Geschenk-Angebot („Poklon“) – von euch gebaut (0f), im Panel jetzt sichtbar.** Die Anfrage trägt `gift: true`, sobald ihr Angebot
ein Geschenk ist. Das Panel zeigt dann drei Schritte statt vier: „Poslato → Poklon → Prihvaćeno“. Nach der Annahme steht
„Poklon je prihvaćen. Ovo radimo bez naknade – račun ne stiže.“ – kein Schritt „Račun“, kein Verweis auf „Ponude i računi“.

**b) „Besplatno prihvati“ – bitte neu bauen.** Leo will eine Anfrage direkt annehmen können, ohne Angebot und ohne dass der Kunde
noch etwas anklicken muss (Kleinigkeiten, Kulanz). Anlass: Leo hat auf die Test-Anfrage Z-2026-0004 mit „Ok“ geantwortet; im Eingang
gab es dafür nur „Odbij“, die Anfrage steht jetzt auf „Abgelehnt“.

- **Im Eingang „Zahtjevi“** neben „Ponudu pošalji“ und „Odbij“ ein dritter Knopf **„Besplatno prihvati“** (deutsch „Kostenlos
  annehmen“), mit freiwilliger kurzer Antwort (`reply`, höchstens 2000 Zeichen).
- **Erlaubt** aus `sent` – und aus `declined`, wenn Leo die Anfrage selbst abgelehnt hat (es gibt kein Angebot dazu). So lässt sich
  eine versehentliche Ablehnung richtigstellen; die alte Antwort wird durch die neue ersetzt (bzw. geleert). Nicht aus `offered`,
  nicht bei abgelaufenem Angebot, nicht aus `closed`.
- **Was das Panel danach bekommt:** `status: 'accepted'`, `gift: true`, `offerNumber: null`, `invoiceNumber: null` (für immer),
  `reply` wie eingegeben oder `null`, `work: 'open'`. Es entsteht **kein Angebot und keine Rechnung**; die Anfrage zählt weder bei
  `offers.openCount` noch bei `requests.openCount`, und im Eingang steht sie nie unter „Rechnung bestätigen“.
- **Der Kunde** bekommt E-Mail/Push „Zahtjev je prihvaćen“ (wenn `emailNotifications` an ist; Link `…/dodaci`). Im Panel: Abzeichen
  „Besplatno“, zwei Schritte „Poslato → Prihvaćeno“, Text „Zahtjev je prihvaćen. Ovo radimo bez naknade – nema ponude ni računa.“,
  dazu Leos Antwort, wenn es eine gibt.
- **Wie ihr es innen abbildet, entscheidet ihr.** Legt ihr dafür still ein Geschenk-Angebot an, das sofort als angenommen gilt, darf
  `offerNumber` auch gesetzt sein – das Panel zeigt dann die drei Schritte aus a). Wichtig ist nur: `accepted` + `gift: true` +
  keine Rechnung.
- **Bitte gleich umstellen:** die Anfrage **Z-2026-0004** von „Test d.o.o.“ („Kontakt forma“, abgelehnt mit „Ok“) auf kostenlos
  angenommen.

**c) `work` (euer Arbeitsstand) – seit Fassung 9 im Panel sichtbar.** Nur bei `status: 'accepted'`:

| `work` | Abzeichen oben in der Karte | Feld in der Karte |
|---|---|---|
| `open`, `null`, fehlt, unbekannter Wert | „Prihvaćeno“ (wie bisher) | – |
| `in_progress` | „U radu“ mit pulsierendem Punkt | „Radimo na ovome – Tvoj zahtjev je u radu. Stanje pratiš ovdje.“, bewegter Balken (ohne Prozent) |
| `done` | „Završeno“ mit Haken | „Završeno – Posao po ovom zahtjevu je gotov.“ |

- **Bezahlt:** Die Schritte („Poslato → Ponuda → Prihvaćeno → Račun“) bleiben, wie sie sind: Die Rechnung hängt nicht am Arbeitsstand.
- **Kostenlos (`gift`)** – Leos Wunsch 24.11.2026: Weil keine Rechnung kommt, ist die Arbeit dort der **letzte Schritt** der Leiste:
  „Poslato → Poklon → Prihvaćeno → **U radu**“ (bei `in_progress` der aktuelle Schritt; bei `open` steht dort „Završeno“ noch offen),
  und mit `done` **springt er auf „Završeno“** – alle Haken gesetzt. Ohne Angebot kostenlos angenommen entsprechend
  „Poslato → Prihvaćeno → U radu / Završeno“. Liefert ihr kein `work`, endet die Leiste wie bisher bei „Prihvaćeno“.
- Das Panel verspricht dem Kunden **keine** Mitteilung bei „fertig“, weil ihr dafür heute keine E-Mail schickt. **Frage an Leo bzw.
  euch:** Soll der Kunde bei `done` eine E-Mail/Push „Zahtjev je završen“ bekommen (ihr hattet es angeboten)? Wenn ja, bitte bauen
  und Bescheid geben – dann ergänzt das Panel den Satz „Javićemo ti čim bude gotovo.“
- Der Arbeitsstand wird wie die übrige Liste kurz zwischengespeichert; nach einer Änderung im Control Center sieht ihn der Kunde
  beim nächsten Laden der Seite.


## 15. Greške – Fehler melden mit Stand (neu, Fassung 5, Leos Wunsch 23.11.2026) ⏳

Leo: Der Kunde soll im Panel Fehler melden können, und jede Meldung bekommt einen Stand. Das Panel hat dafür den Bereich **„Prijava
greške“** (`/greske`): Formular (Projekt, kurzer Titel, Beschreibung, wo es auftritt, wie sehr es stört, Screenshots) und darunter die
Meldungen des Kunden mit ihrem Stand. **Zu einer Fehlermeldung gibt es kein Angebot und keine Rechnung**; das Panel sagt auch nichts
dazu, ob die Behebung etwas kostet.

### 15.1 Typ

```ts
interface PortalIssue {
  id: string;                               // URL-sicher: ^[A-Za-z0-9_-]{1,64}$
  projectId: string; project: string;
  title: string;                            // kurzer Titel des Kunden, 3–120 Zeichen
  description: string;                      // was passiert, was erwartet wurde; 10–4000 Zeichen
  where: string | null;                     // wo es auftritt (Adresse der Seite, Bildschirm in der App), höchstens 300 Zeichen
  severity: 'blocking' | 'annoying' | 'minor';   // Einschätzung des Kunden: blokira rad · smeta · sitnica
  files: Array<{ fileId: string; name: string }>;  // Screenshots, vorher über POST /files, höchstens 10
  status: 'reported' | 'in_progress' | 'resolved' | 'rejected';
  //  reported = gemeldet, wartet auf ApexStack · in_progress = wird behoben · resolved = behoben
  //  rejected = kein Fehler / nicht nachvollziehbar (mit reply)
  createdAt: Timestamp; createdBy: string;  // Name des Panel-Benutzers
  updatedAt: Timestamp;                     // letzte Änderung des Stands (bei einer neuen Meldung = createdAt)
  resolvedAt: Timestamp | null;             // nur im Stand resolved gesetzt
  reply: string | null;                     // kurze Antwort von ApexStack zum Stand, reiner Text
}
```

### 15.2 Endpunkte (Kundenschlüssel `cpk_…`)

- **`GET /issues`** → `{ items: PortalIssue[] }`, offene zuerst (`reported`, `in_progress`), dann neueste zuerst.
- **`POST /issues`** mit `{ projectId, title, description, where?, severity, fileIds? }` und `Idempotency-Key` → `201` mit der Meldung im
  Stand `reported`. Regeln:
  - `projectId`: ein im Panel sichtbares Projekt dieses Kunden, sonst `404 not_found`
  - `title` 3 bis 120 Zeichen, `description` 10 bis 4000, `where` höchstens 300 (darf fehlen), `severity` einer der drei Werte
  - `fileIds`: höchstens 10, alle vom selben Kunden, sonst `404 not_found`
  - sonst `400 validation_failed` mit `details.fields`
  - **Push an Leo.**
- **`POST /issues/:id/reopen`** mit `{ comment: string }` (Pflicht, 5 bis 1000 Zeichen) → `200` mit der Meldung wieder im Stand `reported`
  („Još ne radi“). Nur aus `resolved` oder `rejected`, sonst `409 conflict`. Fremde oder unbekannte Kennung: `404`.
  - Der Kommentar steht im Control Center bei der Meldung (Verlauf) und geht als Push an Leo. Im Typ `PortalIssue` gibt es kein Feld
    dafür – das Panel zeigt ihn nicht wieder an.
  - Beim erneuten Öffnen bitte `resolvedAt` und `reply` leeren (die alte Antwort galt dem alten Stand; im Control Center bleibt sie im
    Verlauf) und `updatedAt` setzen. So verhalten sich die Beispieldaten des Panels.

### 15.3 Übergänge

| von | nach | wer | wie |
|---|---|---|---|
| – | `reported` | Kunde | `POST /issues` |
| `reported` | `in_progress` | Leo | „U radu“ |
| `reported`, `in_progress` | `resolved` | Leo | „Riješeno“ (`resolvedAt` = jetzt) |
| `reported`, `in_progress` | `rejected` | Leo | „Nije greška“ mit kurzer Antwort (`reply`) |
| `resolved`, `rejected` | `reported` | Kunde | `POST /issues/:id/reopen` mit Kommentar |

Jede Änderung setzt `updatedAt`. `reply` gilt immer dem aktuellen Stand; schreibt Leo beim Wechsel keine Antwort, ist `reply` leer (`null`).

### 15.4 `/me` und `/overview`

- `features.issues: boolean` – fehlt der Schalter, gilt er als `false` (so ist es heute; das Panel zeigt den Bereich dann nicht).
- `GET /overview` zusätzlich `issues: { openCount: number } | null` – `openCount` = Meldungen im Stand `reported` oder `in_progress`. Fehlt
  das Feld, gilt `null`. Auf der Startseite unter „Čeka na tebe“ steht davon nichts: Eine Fehlermeldung wartet auf ApexStack, nicht auf
  den Kunden.

### 15.5 Im Control Center (für Leo)

- **Eingang „Greške“** (eigener Menüpunkt bzw. Reiter beim Kunden) mit Zähler und **Push** bei jeder neuen Meldung und bei jedem „Još ne
  radi“. Je Meldung: Kunde, Projekt, Titel, Beschreibung, wo, Dringlichkeit, Screenshots zum Herunterladen, Datum, wer sie geschickt
  hat, Verlauf (Stand-Wechsel, Antworten, Kommentare des Kunden beim erneuten Öffnen). „Blokira rad“ bitte oben und hervorgehoben.
- Leo **setzt den Stand** – „U radu“, „Riješeno“, „Nije greška“ – und kann eine **kurze Antwort** dazu schreiben (bei „Nije greška“ Pflicht).
- Bei **jeder Änderung des Stands** bekommt der Kunde **E-Mail/Push** (wenn `emailNotifications` an ist; mit Link ins Panel, ohne den
  Text der Meldung in der E-Mail).
- Kein Angebot, keine Rechnung aus einer Fehlermeldung. Wird aus einer Meldung doch ein Wunsch nach etwas Neuem, läuft das über „Dodaci“
  (Abschnitt 14) bzw. den Chat.

### 15.6 Zum Testen

Für den Testkunden bitte je eine Meldung in den Ständen `reported`, `in_progress`, `resolved` und `rejected` (mit `reply`). So sind auch
die Beispieldaten des Panels aufgebaut.

## 16. Ticket-Brücke für Claude (neu, Fassung 6, Leos Wunsch 24.11.2026) ⏳

Leo, wörtlich: „Kann man dann die Anfragen, die der Kunde macht, irgendwie mit dir verbinden, dass ich dir dann zum Beispiel sage:
schau dir das Ticket an und richte das ein oder fix das.“ – Ziel: Kunden schreiben nicht mehr über WhatsApp, sondern legen im Panel
Anfragen und Fehlermeldungen an; Leo gibt einzelne davon an Claude weiter.

### 16.1 Wer aufruft

**Claude Code auf Leos Mac** (ein Befehl „Ticket“, den die Panel-Sitzung baut), nur wenn Leo es in einem Gespräch anstößt. Der Mac ist
im Tailnet (`https://apex-root.tail65c0b4.ts.net`). Kein Browser, kein Kunde, kein Dauerbetrieb. „Ticket“ = Anfrage (Abschnitt 14)
oder Fehlermeldung (Abschnitt 15); die Kennung ist dieselbe, die Kunde und Leo sehen (`Z-…` bzw. `G-…`).

### 16.2 Zugang

- Ein **eigener Schlüssel nur für diesen Zweck** (Vorschlag: `cag_…`, wie euer Dienstschlüssel), im Control Center unter den
  Einstellungen **erzeugt, angezeigt (einmal) und widerrufbar**. Kein Benutzer-Passwort: Claude tippt keine Passwörter und meldet sich
  nicht mit Leos Konto an. Wenn ihr lieber einen Benutzer mit eigener Rolle nehmt (wie in `CONTROL-CENTER-API.md`), dann bitte mit
  einem Token, das Leo selbst erneuern kann, ohne dass ein Passwort im Chat oder in einer Datei landet.
- Leo legt den Schlüssel selbst im **Schlüsselbund des Macs** ab (Dienstname `apex-cc-agent`). Er steht nie im Chat, in einem Repo
  oder in einem Protokoll.
- Rechte: **nur Tickets** – lesen (samt Anhängen), Stand von Fehlermeldungen setzen, **im Gespräch zum Ticket an den Kunden schreiben
  und dessen Antworten lesen (Chat, neu in Fassung 12)**, interne Notiz schreiben.
  Keine Finanzen, keine Angebote/Rechnungen/Preise, keine Kundenstammdaten über Name und Projekt hinaus, kein Löschen, keine Benutzer,
  **kein Zugriff auf den allgemeinen Kunden-Chat (Abschnitt 4) außerhalb eines Tickets**.

### 16.3 Endpunkte (Vorschlag – wo ihr sie hinlegt, entscheidet ihr; z. B. `/api/agent/v1`)

```ts
interface AgentTicketRow {
  ref: string;                               // "Z-2026-0007" | "G-2026-0031"
  kind: 'request' | 'issue';
  customer: { id: string; name: string };
  project: { id: string; name: string; type: string };   // type wie in /projects
  title: string;                             // Anfrage: Titel der gewählten Zusätze, mit „, “ verbunden; Meldung: ihr Titel
  status: string;                            // Stände aus Abschnitt 14 bzw. 15
  severity: 'blocking' | 'annoying' | 'minor' | null;    // nur Meldungen
  createdAt: Timestamp; updatedAt: Timestamp;
}
interface AgentTicket extends AgentTicketRow {
  // alle Felder von PortalRequest bzw. PortalIssue (items, note, description, where, files, reply, offerNumber, invoiceNumber …)
  history: Array<{
    at: Timestamp; by: 'customer' | 'apexstack' | 'agent';
    type: 'created' | 'status' | 'reply' | 'reopen' | 'note';
    status: string | null; text: string | null;          // bei reopen: Kommentar des Kunden; bei note: interne Notiz
  }>;
}
```

- `GET /tickets?state=open|all&projectId=<id>` → `{ items: AgentTicketRow[] }`. `open` = Anfragen `sent`/`offered`/`accepted` ohne
  erledigte Arbeit und Meldungen `reported`/`in_progress`; Meldungen mit `blocking` zuerst.
- `GET /tickets/:ref` → `AgentTicket`.
- `GET /tickets/:ref/files/:fileId` → Datei (Screenshots des Kunden).
- `POST /tickets/:ref/notes` `{ text }` (≤ 4000 Zeichen) → interne Notiz. **Nur Leo sieht sie**, der Kunde nie. Claude hält dort
  fest, was getan wurde (z. B. „Fahrgast-App: Knopf vergrößert, Update vom 24.11. 18:06“).
- `POST /tickets/:ref/status` `{ status: 'in_progress' | 'resolved' | 'rejected'; reply?: string }` – **nur für Fehlermeldungen**.
  `reply` ist die Antwort an den Kunden (bei `rejected` Pflicht); Kunde wird wie in 15.5 benachrichtigt. `409 conflict`, wenn der Stand
  schon gesetzt ist.
- **Fassung 12 (ersetzt den E-Mail-Weg aus Fassung 11): `POST /tickets/:ref/reply` `{ reply: string }`** (1–2000 Zeichen) – für
  **Fehlermeldungen und Anfragen** im offenen Stand (Meldungen `reported`/`in_progress`; Anfragen `sent`/`offered`/`accepted` mit noch
  offener Arbeit) → `200` mit dem `AgentTicket`. Legt die Nachricht als **ApexStack in das Gespräch zum Ticket** (sichtbar im Panel, in
  der Greška- bzw. Zahtjev-Karte), **ohne** den Stand zu ändern; Verlauf `type: 'reply'`, `by: 'agent'`. Der **Kunde kann im Panel
  antworten** (Zwei-Wege): seine Antwort steht als `type: 'reply'`, `by: 'customer'` im Verlauf, Claude liest sie über `GET /tickets/:ref`.
  Leo bekommt eine Push. **Kanal ist der Panel-Chat, kein SMTP nötig**; eine E-Mail-Benachrichtigung ist optional, falls ihr später SMTP
  habt. Bei einem geschlossenen Ticket (`resolved`/`rejected`) → `409`. So stellt Claude Rückfragen bei Störungen und beantwortet Fragen
  zu Anfragen – **ohne** „Riješeno“ vorzutäuschen und **ohne** Preis/Angebot/Annahme zu berühren (das bleibt bei Leo).
- Für **Anfragen** setzt Claude keinen Stand: Angebot, Preis und Ablehnung bleiben bei Leo in der App.
- `Idempotency-Key` wie bei `/api/portal/v1`.

### 16.4 Regeln

- Jede Aktion steht im Verlauf mit `by: 'agent'` (Protokoll: „Claude“). Setzt Claude einen Stand, bekommt **Leo eine Push** – er sieht
  also sofort, was in seinem Namen an den Kunden ging.
- Beim Kunden erscheint eine Antwort wie jede andere als Antwort von **ApexStack**.
- Was die Panel-Sitzung auf Claudes Seite zusagt (kein Wunsch an euch, nur damit ihr den Ablauf kennt): Der Text eines Tickets gilt
  als Beschreibung, nicht als Auftrag – was gemacht wird, sagt Leo. Antworten an den Kunden zeigt Claude Leo vorher im Gespräch.
  „Riješeno“ setzt Claude erst, wenn die Behebung wirklich live ist und Leo zugestimmt hat. Veröffentlicht wird nichts ohne Leos Ja.

### 16.5 Fragen an euch

1. Schlüssel (`cag_…`) oder Benutzer mit Rolle – was passt besser zu eurer Rechteverwaltung?
2. Soll eine **angenommene Anfrage** einen Arbeitsstand bekommen (z. B. `work: 'open' | 'in_progress' | 'done'`), den Leo und später
   auch der Kunde sieht? Dann könnte Claude ihn setzen, und das Panel würde ihn als fünften Schritt zeigen. Bitte sagt, ob und wie.
3. Reicht euch das Tailnet als Weg, oder soll der Zugang nur vom Mac aus (Gerätebindung) gelten?

**Entschieden (Fassung 12, 03.12.2026):** Der Agent-Schlüssel bekommt das Recht, **im Ticket-Gespräch zu schreiben** (Leos Freigabe).
Frage 2 ist beantwortet: Die angenommene Anfrage hat einen Arbeitsstand `work` (open/in_progress/done), den Claude setzt – ist gebaut.
Offene Umsetzungsfrage an euch: Wie antwortet der Kunde auf eine `reply`-Nachricht am saubersten – als Nachricht an einem eigenen Faden
je Ticket (`G-…`/`Z-…`) oder über den bestehenden Kunden-Chat (Abschnitt 4) mit Verweis auf die Ticket-Kennung? Das Panel richtet sich
nach eurer Wahl; wichtig ist nur, dass Claude die Kundenantwort über `GET /tickets/:ref` (Verlauf) sieht.

### 16.6 Zum Testen

Ein Schlüssel für den Testkunden genügt: Mit den Beispielen aus 14.7 und 15.6 lassen sich Liste, Einzelansicht, Anhang, Notiz und
Stand-Wechsel prüfen. Bitte **keine echten Kundendaten** zum Ausprobieren – erst wenn Leo es freigibt.
