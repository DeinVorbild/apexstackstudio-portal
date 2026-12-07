# Datenmodell des Panels

Stand 24.11.2026. Die Oberfläche des Panels arbeitet **nur** mit diesen Typen. Sie entsprechen `KUNDENPANEL-SCHNITTSTELLE.md`
(Control Center, `/api/portal/v1`) – **im Zweifel gilt jenes Dokument**. Teile, die das Control Center noch nicht gebaut hat
(Angebote, Freigaben, App-Nutzung, Aktivität, seit 23.11.2026 auch Anfragen „Dodaci“ und Fehlermeldungen „Prijava greške“), stehen
hier nach unserer Vorgabe (`VORGABE-CONTROL-CENTER.md`, Fassung 7) und sind mit ⏳ markiert.
Chat, Dateien und die Passwort-Mail sind seit der Fassung „15.11.2026, nachts“ im Control Center gebaut.

Woher die Daten kommen, entscheidet ein Adapter:

- `mock` – Beispieldaten (Entwicklung, `APEX_CC_MOCK=1`), alle Bereiche vorhanden
- `portalV1` – die echte Kunden-Schnittstelle: Dienstschlüssel `cps_…` nur für die Einladung, sonst der Kundenschlüssel `cpk_…`
  des angemeldeten Benutzers. Der Kunde ergibt sich allein aus dem Schlüssel; das Panel nimmt nie eine Kunden-ID vom Browser an.

Regeln: Geld in Cent (`…Cents` + `currency`), Zeitpunkte ISO 8601 UTC (Anzeige in Europe/Podgorica), Tage `JJJJ-MM-TT`
(Besucher-Tageswerte sind UTC-Tage), Prozent 0–100 oder `null` = keine Daten, Listen als `{ items: [...] }`.
`null` heißt „nicht eingerichtet / keine Daten“ und wird **nie** als 0 angezeigt.

```ts
type Day = string; type Timestamp = string;
type Lang = 'me' | 'en' | 'de';
type ProjectType = 'website' | 'ios_app' | 'android_app' | 'web_app' | 'api' | 'database' | 'software' | 'other';
interface Count { name: string; count: number }

// ---- Wer ist angemeldet, was gibt es ----
interface PortalMe {
  customer: { number: string; name: string; language: Lang };                      // number z. B. "K-0007"
  user: { id: string; name: string; email: string };
  projects: Array<{ id: string; name: string; type: ProjectType; domain: string | null }>;
  /** Menü danach bauen, leere Bereiche ausblenden */
  features: { websites: boolean; visitors: boolean; uptime: boolean; domains: boolean; apps: boolean; invoices: boolean; reports: boolean;
              chat: boolean; files: boolean;                                    // im Control Center true
              offers: boolean; approvals: boolean; activity: boolean;          // ⏳ im Control Center vorerst false
              requests?: boolean; issues?: boolean };                          // ⏳ „Dodaci“, „Prijava greške“ – fehlt = false
  key: { name: string; expiresAt: Timestamp | null };
  preferences: { emailNotifications: boolean; language: Lang };
}

// ---- Startseite ----
interface PortalOverview {
  asOf: Timestamp;
  status: 'ok' | 'warning' | 'down';     // down = mind. eine Website nicht erreichbar · warning = z. B. Domain läuft bald ab
  websites: { total: number; up: number; down: Array<{ name: string; since: Timestamp | null }> };
  uptime30dPercent: number | null;
  visitors: { today: number; last7Days: number; previous7Days: number; last30Days: number; euExcluded: boolean } | null;
  invoices: { openCount: number; openCents: number; overdueCount: number; currency: string } | null;
  nextExpiry: { kind: 'domain' | 'ssl'; name: string; date: Day; days: number } | null;
  nextMaintenance: { project: string; title: string | null; startsAt: Timestamp } | null;
  chat?: { unread: number } | null;              // ungelesene Nachrichten von ApexStack
  offers?: { openCount: number } | null;         // ⏳
  approvals?: { pendingCount: number } | null;   // ⏳
  requests?: { openCount: number } | null;       // ⏳ Anfragen im Stand offered (wartet auf den Kunden); fehlt = null
  issues?: { openCount: number } | null;         // ⏳ Fehlermeldungen im Stand reported + in_progress; fehlt = null
}

// ---- Projekte mit Stand ----
interface PortalProjects {
  items: Array<{
    id: string; name: string; type: ProjectType; domain: string | null; liveUrl: string | null;
    stage: 'planning' | 'development' | 'live' | 'paused';
    progressPercent: number | null;
    nextStep: { text: string; waitingFor: 'customer' | 'apexstack'; dueDate: Day | null } | null;
    updatedAt: Timestamp;
  }>;
}

// ---- Websites, Erreichbarkeit ----
interface PortalWebsites {
  items: Array<{
    projectId: string; name: string; domain: string; url: string | null;      // url ohne Zugangsdaten!
    status: 'up' | 'down' | 'unknown'; downSince: Timestamp | null;
    uptime30dPercent: number | null; avgLatencyMs: number | null;
    visits7d: number | null;                                                    // null = keine Zählung
    speed: { performance: number | null; seo: number | null; measuredAt: Timestamp } | null;   // PageSpeed, Handy, 0–100
  }>;
}
interface PortalUptime {                 // days 7–90
  days: number;
  monitors: Array<{ id: string; name: string; url: string; uptimePercent: number | null; avgLatencyMs: number | null;
                    daily: Array<{ day: Day; uptimePercent: number | null }> }>;
  incidents: Array<{ monitor: string; startedAt: Timestamp; endedAt: Timestamp | null; minutes: number | null }>;   // endedAt null = läuft noch
}

// ---- Besucher (Cloudflare Web Analytics, ohne Cookies, ohne Bots) ----
interface PortalVisitors {               // days 7–180
  days: number;
  sites: Array<{ siteId: string; host: string; projectId: string | null; euExcluded: boolean;
                 totals: { visits: number; pageViews: number; visitsPrev: number; pageViewsPrev: number };
                 daily: Array<{ day: Day; visits: number; pageViews: number }> }>;   // lückenlos, ältester zuerst
}
interface PortalVisitorsToday {          // heute bis jetzt gegen gestern bis zur gleichen Uhrzeit
  date: Day | null; until: string | null; source: 'live' | 'stored'; total: number; totalBefore: number;
  sites: Array<{ siteId: string; host: string; visits: number; pageViews: number; visitsBefore: number; euExcluded: boolean }>;
}
interface PortalVisitorDetail {          // letzte 7 Tage
  siteId: string; host: string; euExcluded: boolean; period: { from: Day; to: Day } | null;
  visits: number; pageViews: number;
  topPages: Count[]; countries: Count[]; referrers: Count[]; devices: Count[]; browsers: Count[];   // referrers: "" = direkt
  loadTimeMs: { p50: number | null; p75: number | null };
  updatedAt: Timestamp | null;
}

// ---- Domains, Wartungen ----
interface PortalDomains { items: Array<{ name: string; expiresAt: Day | null; sslValidTo: Timestamp | null; daysLeft: number | null }> }
interface PortalMaintenance {
  upcoming: Array<{ project: string; title: string | null; status: 'scheduled' | 'active'; startsAt: Timestamp; endsAt: Timestamp | null }>;
  past: Array<{ project: string; title: string | null; status: 'completed' | 'failed'; startsAt: Timestamp; endsAt: Timestamp | null }>;
}

// ---- Apps ----
interface PortalApps {
  items: Array<{
    appId: string; projectId: string | null; name: string; platform: 'ios' | 'android';
    version: string | null; published: boolean;                 // false = noch Testphase
    rating: number | null; ratingCount: number; storeUrl: string | null;
    downloads?: { last30Days: number; previous30Days: number; total: number | null } | null;   // ⏳
    activeDevices?: { last7Days: number; last30Days: number } | null;                          // ⏳
  }>;
}
interface PortalAppUsage {               // ⏳ days 7–180
  days: number;
  apps: Array<{ appId: string; name: string; platform: 'ios' | 'android';
                daily: Array<{ day: Day; downloads: number | null; activeDevices: number | null }> }>;
}
interface PortalActivity {               // ⏳ Zahlen aus dem Geschäft des Kunden
  days: number;
  projects: Array<{ projectId: string; project: string;
    metrics: Array<{ key: 'rides' | 'orders' | 'fault_reports' | 'requests' | string; name: string;
                     total: number; totalPrevious: number; daily: Array<{ day: Day; value: number }> }> }>;
}

// ---- Geld ----
interface PortalInvoices {
  items: Array<{ number: string; issueDate: Day; dueDate: Day;                              // PDF über die Nummer
                 status: 'open' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';     // Entwürfe nie zeigen
                 totalCents: number; paidCents: number; currency: string; project: string | null }>;
}
interface PortalOffer {                  // ⏳
  number: string; date: Day; validUntil: Day | null;
  status: 'sent' | 'accepted' | 'declined' | 'expired';
  totalCents: number; currency: string; project: string | null; title: string | null;
  acceptedAt: Timestamp | null; acceptedBy: string | null;
  requestId?: string | null;             // ⏳ Angebot zu einer Anfrage aus „Dodaci“; fehlt = null
  invoiceNumber?: string | null;         // ⏳ Rechnung zum angenommenen Angebot – erst nach Leos Bestätigung im Control Center; fehlt = null
}
interface PortalReports { months: string[] }   // "2026-11", neueste zuerst; Bericht als JSON (/reports/:month) und PDF

// ---- Chat und Dateien (gebaut), Freigaben (⏳) ----
interface ChatMessage {
  id: string;                                                     // fortlaufende Zahl als Text: Reihenfolge und Zeiger für before/after
  at: Timestamp; from: 'customer' | 'apexstack'; authorName: string;
  text: string;                                                   // max. 4000 Zeichen; leer, wenn nur Dateien
  attachments: Array<{ fileId: string; name: string; sizeBytes: number; mime: string }>;
}
interface PortalFile {
  id: string; name: string; sizeBytes: number; mime: string; uploadedAt: Timestamp;
  uploadedBy: 'customer' | 'apexstack'; uploaderName: string; projectId: string | null;
  category: 'material' | 'design' | 'document' | 'other';
}
interface PortalApproval {               // ⏳
  id: string; projectId: string; project: string; title: string; description: string | null;
  previewUrl: string | null; files: Array<{ fileId: string; name: string }>;
  status: 'pending' | 'approved' | 'changes_requested';
  requestedAt: Timestamp; respondedAt: Timestamp | null; respondedBy: string | null; comment: string | null;
}

// ---- Anfragen „Dodaci“ (⏳ Vorgabe Abschnitt 14) ----
interface PortalRequest {
  id: string;                                                     // URL-sicher: ^[A-Za-z0-9_-]{1,64}$
  projectId: string; project: string;
  items: Array<{ code: string; title: string }>;                  // code = Katalog-Kennung des Panels, title = Titel in der Sprache des Kunden
  note: string | null;                                            // höchstens 2000 Zeichen
  files: Array<{ fileId: string; name: string }>;                 // höchstens 10
  status: 'sent' | 'offered' | 'accepted' | 'declined' | 'closed';
  createdAt: Timestamp; createdBy: string;
  offerNumber: string | null;
  invoiceNumber: string | null;                                   // null, bis Leo die Rechnung bestätigt hat (auch im Stand accepted)
  reply: string | null;
}

// ---- Fehlermeldungen „Prijava greške“ (⏳ Vorgabe Abschnitt 15) ----
interface PortalIssue {
  id: string;                                                     // URL-sicher: ^[A-Za-z0-9_-]{1,64}$
  projectId: string; project: string;
  title: string;                                                  // 3–120 Zeichen
  description: string;                                            // 10–4000 Zeichen
  where: string | null;                                           // höchstens 300 Zeichen
  severity: 'blocking' | 'annoying' | 'minor';
  files: Array<{ fileId: string; name: string }>;                 // höchstens 10
  status: 'reported' | 'in_progress' | 'resolved' | 'rejected';
  createdAt: Timestamp; createdBy: string; updatedAt: Timestamp; resolvedAt: Timestamp | null;
  reply: string | null;
}
```

Der Katalog der „Dodaci“ (16 Einträge mit Kennung, Art des Projekts, Pflicht-Beschreibung) liegt fest im Panel:
`src/components/panel/write/addons/catalog.ts`; Texte je Sprache in `src/messages/<sprache>.addons.json`, Bilder in `AddonArt.tsx`.
Preise stehen dort bewusst nicht.

## Funktionen des Daten-Adapters

Jede Funktion arbeitet für den **angemeldeten Benutzer** (dessen Schlüssel holt die Datenschicht aus der Sitzung; nie vom Browser).

Lesen: `getMe`, `getOverview`, `getProjects`, `getWebsites`, `getUptime(days)`, `getVisitors(days)`, `getVisitorDetail(siteId)`,
`getVisitorsToday`, `getDomains`, `getMaintenance`, `getApps`, `getInvoices`, `getInvoicePdf(number)`, `getReports`,
`getReport(month)`, `getReportPdf(month, lang)`, `getChat(before?, limit?)` (neueste zuerst), `getChatUpdates(after?)` (älteste zuerst,
`unread`, `readUpTo`), `getFiles(projectId?)`, `downloadFile(id)`.
Schreiben: `updatePreferences(...)`, `sendChatMessage(text, fileIds?)` (Text oder Datei, höchstens 10 Dateien), `markChatRead(upTo)`,
`uploadFile(file, projectId?, category?)` (25 MB; jpg, jpeg, png, webp, heic, heif, svg, pdf, docx, xlsx, txt, zip).
⏳ `getAppUsage(days)`, `getActivity(days)`, `getOffers`, `getOfferPdf(number)`, `acceptOffer(number)`, `getApprovals`,
`respondApproval(id, decision, comment)`.
⏳ „Dodaci“: `getRequests`, `createRequest({ projectId, items, note?, fileIds? }, idempotencyKey?)` (1–8 Einträge, Text bis 2000 Zeichen,
höchstens 10 Dateien; fremdes Projekt oder fremde Datei → `not_found`), `withdrawRequest(id)` (nur aus `sent`, sonst `conflict`).
`acceptOffer` liefert zusätzlich `invoiceNumber` – in der Regel `null`: Seit dem 24.11.2026 (Vorgabe Fassung 7) entsteht die Rechnung
nicht mehr mit der Annahme, sondern erst, wenn Leo sie in der Control-Center-App bestätigt hat; danach steht sie in `getInvoices`, und
Angebot und Anfrage tragen ihre Nummer. Liefert das Control Center die Nummer doch schon bei der Annahme („automatisch“), versteht das
Panel das weiter. Die Schritte einer Anfrage: `src/components/panel/write/addons/request-step.ts` (angenommen ohne Rechnung = Schritt 3
erledigt, „Račun“ offen).
⏳ „Prijava greške“: `getIssues` (offene zuerst), `createIssue({ projectId, title, description, where?, severity, fileIds? }, idempotencyKey?)`,
`reopenIssue(id, comment)` (Kommentar 5–1000 Zeichen; nur aus `resolved` oder `rejected`, sonst `conflict`).
Im Adapter `portalV1` rufen die Funktionen für Anfragen und Fehlermeldungen die vereinbarten Adressen schon auf (`/requests`, `/issues`);
die für Angebote melden weiter „noch nicht verfügbar“, bis das Control Center Abschnitt 6 gebaut hat (das Schema `offersSchema` liegt bereit).
Dienstschlüssel (ohne Sitzung): `lookupInvitation(token)`, `redeemInvitation(token, email, name)` → `{ userId, key, customer }`,
`sendPasswordResetMail(userId, link)` → Control Center verschickt die Mail (Link muss mit `PORTAL_URL` beginnen, 3 je Benutzer und Stunde).

Alle `POST` mit Kundenschlüssel tragen `Idempotency-Key: <uuid>` (gleicher Schlüssel in 24 h → gleiche Antwort, Header `idempotent-replay: true`).

Fehler der Schnittstelle: `400 validation_failed` (mit `details.fields`), `400 bad_request`, `401 unauthorized` (auch gesperrter Benutzer →
abmelden), `404 not_found`, `409 conflict`, `413 too_large`, `415 unsupported_type`, `429 too_many_requests` (`retry-after`), `502 mail_failed`.
Grenzen je Schlüssel und Minute: 120 allgemein, `/invitations/*` und `/users/password-reset-mail` 10, `/visitors/today` 10, `POST /files` 30.
Zwischenspeicher: Anfragen und Fehlermeldungen 1 Minute; nach jedem Schreiben (anlegen, zurückziehen, annehmen, wieder öffnen)
sind alle Einträge des Benutzers verworfen. Im Beispielmodus gilt der Zwischenspeicher zusätzlich nur, solange `.data/mock.json`
unverändert ist – so wirken `npm run mock:offer` (auch `--invoice`, Leos Bestätigung der Rechnung), `mock:issue` und `mock:reply` im
laufenden Server sofort.
Chat abfragen: alle 5 s bei offenem Chat, sonst alle 60 s. Im Tailnet ist die Schnittstelle nach dem Deploy auch unter
`https://apex-root.tail65c0b4.ts.net/api/portal/v1` erreichbar (echte Daten – zum Testen nur den Testkunden nehmen).
