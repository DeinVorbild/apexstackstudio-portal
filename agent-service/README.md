# Agent-Dienst der Ticket-Brücke (Auto-Antworten im Kundenportal)

Cloud-Dienst (läuft 24/7 auf dem Root-Server), der **neue Kundennachrichten** in Tickets erkennt, mit der
Anthropic-API eine Antwort **entwirft** und sie — je nach Modus — dem Kunden in den **Ticket-Chat** legt oder
nur als **interne Notiz** für Leo ablegt. Umsetzung von Abschnitt **16** (`VORGABE-CONTROL-CENTER.md`, Fassung 12).

> **Stand: Grundgerüst, läuft noch NICHT live.** Getestet ist der ganze Ablauf **gegen den Mock**
> (`../agent-cli/mock/tickets.json`), ohne echten Schlüssel und ohne API-Kosten. Bevor es echt läuft, fehlen:
> 1. **CC-Seite (Fassung 12):** Endpunkt `POST /tickets/:ref/reply` + Chat-Recht für den Agent-Schlüssel.
>    Ohne ihn kann der Dienst dem Kunden nichts schreiben (bis dahin nur `dry` = interne Notiz).
> 2. **Server-Schlüssel:** `APEX_CC_AGENT_KEY=cag_…` in `/etc/apex-ticket-agent/env` (der `ANTHROPIC_API_KEY` liegt schon dort).
> 3. **Leos Entscheidung:** „Fix selbst live schalten?" betrifft nur Code-Deploys — die macht dieser Dienst
>    bewusst **nicht**, er führt nur das Gespräch.

## Was er tut (und was nicht)

- **Tut:** liest offene Tickets, erkennt die letzte Kundennachricht, entwirft eine Antwort (crnogorski/ijekavica,
  als **ApexStack-Assistent**, mit Hinweis auf automatische Antwort — EU-KI-Verordnung Art. 50), und schickt sie
  (`live`) oder notiert sie (`dry`). Wiederholschutz je Ticket über einen kleinen Zustand (`state.json`).
- **Tut NICHT:** keine Preise/Angebote/Rechnungen, nichts als „riješeno" markieren, kein Code live schalten,
  nie als „Leo" auftreten. Diese Schritte bleiben bei Leo. (Der Agent-Schlüssel kann sie technisch gar nicht.)

## Befehle

```
node agent.mjs status            # Einstellungen (ohne Schlüsselwerte)
node agent.mjs once [--no-llm]   # eine Runde (zum Testen; --no-llm = Platzhalter statt Modell, keine Kosten)
node agent.mjs run               # Dauerbetrieb (für systemd)
```

Offline testen (wie hier geprüft):

```
APEX_AGENT_MOCK=1 APEX_AGENT_STATE=/tmp/apex-ticket-agent-state.json node agent.mjs once --no-llm
```

## Einstellungen (Umgebung / `/etc/apex-ticket-agent/env`)

| Variable | Bedeutung | Standard |
|---|---|---|
| `ANTHROPIC_API_KEY` | API-Schlüssel (kostet pro Nachricht) | — (Pflicht, außer `--no-llm`/mock) |
| `APEX_CC_AGENT_KEY` | Ticket-Brücke `cag_…` | — (Pflicht, außer mock) |
| `APEX_CC_AGENT_URL` | CC-Agent-API | `http://127.0.0.1:4100/api/agent/v1` |
| `APEX_AGENT_MODE` | `dry` (interne Notiz) / `live` (Antwort an Kunden) | `dry` |
| `APEX_AGENT_MODEL` | Modell | `claude-sonnet-5-5` |
| `APEX_AGENT_POLL` | Sekunden zwischen den Runden | `30` |
| `APEX_AGENT_STATE` | Zustandsdatei | `/var/lib/apex-ticket-agent/state.json` |
| `APEX_AGENT_MOCK` | `1` = offline gegen Mock | aus |

Schlüssel stehen **nie** im Chat, im Repo oder in einem Log; der Dienst gibt nur „gesetzt/FEHLT" aus.

## Als Dienst installieren (Root-Server, später)

```
# Code nach /opt/apex-ticket-agent spiegeln (agent-service/ + agent-cli/mock entfällt in prod)
install -m 644 apex-ticket-agent.service /etc/systemd/system/apex-ticket-agent.service
systemctl daemon-reload
systemctl enable --now apex-ticket-agent          # startet im Modus aus /etc/apex-ticket-agent/env (erst dry!)
journalctl -u apex-ticket-agent -f                 # mitlesen
```

**Reihenfolge fürs Scharfschalten:** erst `APEX_AGENT_MODE=dry` mit einem Testkunden laufen lassen und die
Entwürfe (interne Notizen) prüfen → dann `live` + Go4Y/Miloš. Umschalten = Zeile in `/etc/apex-ticket-agent/env`
ändern und `systemctl restart apex-ticket-agent`.
