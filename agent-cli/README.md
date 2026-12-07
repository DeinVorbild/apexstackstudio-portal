# Ticket-Befehl für Claude (Mac-Seite der „Ticket-Brücke")

Setzt **Abschnitt 16** (`VORGABE-CONTROL-CENTER.md`) bzw. **Abschnitt 7** (`ApexStackStudio-Control-Center/docs/KUNDENPANEL-SCHNITTSTELLE.md`)
auf der Mac-Seite um. Leo sagt im Gespräch „schau dir **G-…** an und fix das" oder „richte **Z-…** ein", und Claude liest
das Ticket aus dem Control Center und bearbeitet es bis zu Leos Freigabe.

> **Stand: LIVE.** Die CC-Seite `/api/agent/v1` ist **auf dem Server gebaut**, der Schlüssel `cag_…` liegt im
> Schlüsselbund (`apex-cc-agent`), und dieser Befehl ist **read-only gegen die echte Schnittstelle getestet**
> (`me`, `list`, `show`). Schreibende Aktionen (`status`/`work`/`note`) wurden **absichtlich NICHT** automatisch
> ausgeführt — die laufen nur, wenn Leo dabei ist.

## Benutzung

```
node agent-cli/ticket.mjs me                              # Schlüssel prüfen (GET /me)
node agent-cli/ticket.mjs list [--all] [--project <uuid>] # offene Tickets, Fehler zuerst
node agent-cli/ticket.mjs show <ref>                      # ein Ticket im Detail (G-… / Z-…)
node agent-cli/ticket.mjs note <ref> "<text>"             # interne Notiz (nur Leo)
node agent-cli/ticket.mjs reply <ref> "<text>"            # Rückfrage/Antwort an den Kunden über den Panel-Chat (G-… und Z-…) *
node agent-cli/ticket.mjs status <G-ref> <in_progress|resolved|rejected> [--reply "…"] [--live]
node agent-cli/ticket.mjs work   <Z-ref> <open|in_progress|done> [--live]
```

`--mock` erzwingt den Offline-Modus (liest/schreibt `mock/tickets.json`), zum Üben ohne echte Daten.

> \* **`reply`** braucht den neuen Endpunkt `POST /tickets/:ref/reply` (Vorgabe `VORGABE-CONTROL-CENTER.md` **Fassung 12**, Abschnitt 16.3).
> Er legt eine Rückfrage/Antwort als **ApexStack in den Panel-Chat** des Tickets, **ohne** den Stand zu ändern — der Kunde antwortet im
> Panel (zwei Wege), Claude liest es über `show`. Nötig, weil `status` eine Kundenantwort nur an einen Statuswechsel hängt (erneutes
> Setzen → `409`). Bis das Control Center `/reply` + das Chat-Recht gebaut hat, läuft `reply` nur im `--mock`-Modus; echt schreibt Leo
> die Rückfrage bis dahin selbst im CC-Chat.

## Modus

- **ECHT (Standard):** sobald ein Schlüssel vorhanden ist. Basis `https://apex-root.tail65c0b4.ts.net/api/agent/v1`
  (nur im Tailnet), Header `Authorization: Bearer <cag_…>`. URL über `APEX_CC_AGENT_URL` überschreibbar.
- **MOCK:** mit `--mock` oder wenn kein Schlüssel da ist.

Der Schlüssel steht nie im Chat, in einem Repo oder in einem Protokoll. Er kommt aus
**Control Center → Einstellungen → Sicherheit → „Claude-Zugang (Ticket-Brücke)"** und liegt im Schlüsselbund `apex-cc-agent`.

## Fest eingebaute Grenzen (Abschnitt 7 / 16.2)

- **Fehlermeldungen (G-…):** `status` setzen + Antwort an den Kunden. `resolved` nur mit `--live`, `rejected` nur mit `--reply`.
- **Anfragen (Z-…):** `work` (Arbeitsstand) setzen und per `reply` Rückfragen/Antworten in den Chat. **Kein** Angebot, Preis, Rechnung, Ablehnung — das bleibt bei Leo.
- `done` / `resolved` nur mit `--live` (die Arbeit ist wirklich live und Leo hat zugestimmt).
- Antworten an Kunden gehen als **ApexStack** in den Panel-Chat des Tickets — Claude zeigt sie Leo **vorher**.
- Jede schreibende Aktion steht im Verlauf als „Claude"; Leo bekommt eine Push.
- Keine Finanzen/Beträge, kein Löschen, keine Benutzer. Kein Dauerbetrieb — nur wenn Leo es anstößt.

## 16.5 — beantwortet (durch die CC-Seite)

1. **Schlüssel `cag_…`** (kein Benutzer mit Rolle). ✅
2. **Arbeitsstand `work`** für angenommene Anfragen (open/in_progress/done) — Claude darf ihn setzen, Panel zeigt ihn. ✅
3. Zugang über **Tailnet**. ✅
