# Auftrag ans Control Center: Apps und Technik für Kunden verständlich machen

> Von der Panel-Sitzung, 15.11.2026. Gehört zu `VORGABE-CONTROL-CENTER.md` (Fassung 4, Abschnitt 13) – hier als eigene Datei zum Weitergeben.
> Grundlage bleibt eure `KUNDENPANEL-SCHNITTSTELLE.md`; alles hier ist **zusätzlich** zu `/api/portal/v1`, nichts Bestehendes ändert sich.
> Bitte danach `KUNDENPANEL-SCHNITTSTELLE.md` um die neuen Felder ergänzen und kurz Bescheid geben, was gebaut ist.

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

## 13.5 Nachtrag (15.11.2026 nachmittags): interne Apps – Leos Wunsch

Leo: „Go4Y Admin ist eine App intern für den Inhaber, sie wird nirgendwo gepostet.“ Das Panel zeigt solche Apps jetzt in einem
eigenen Abschnitt „Interne aplikacije“ – ohne Store-Weg, Bewertungen und Downloads, mit dem Projektstand (Planiranje → Razvoj → Uživo).
Bis ihr liefert, erkennt das Panel interne Apps am Namen („Admin“, „intern…“). Bitte:

- Am Projekt ein Schalter **„Interne App (wird nicht veröffentlicht)“** in der Control-Center-App, z. B. Spalte `portal_internal boolean`.
- `GET /projects`: zusätzlich `internal: boolean` (true = intern).
- `GET /apps`: zusätzlich `distribution: 'store' | 'internal'` (aus dem Projekt; Standard `store`).
- Ist es gesetzt, gilt es immer – auch gegen den Namen (z. B. eine öffentliche App, die „Admin“ heißt).
- Kandidaten heute: „Go4Y Admin (iOS)“ = intern. Bitte Leo fragen, ob „Master-Panel (iOS)“ (MasterLift) auch intern ist.
