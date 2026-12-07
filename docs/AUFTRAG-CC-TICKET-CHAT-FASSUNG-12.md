# Auftrag an die Control-Center-Sitzung — Ticket-Chat (Fassung 12)

Bezug: `VORGABE-CONTROL-CENTER.md`, Abschnitt 16.3 (Fassung 12, 03.12.2026).
Ziel: Claude kann im Ticket mit dem Kunden chatten — für **Störungen** (Prijava greške, `G-…`)
UND **Anfragen/Zusätze** (Dodaci/Zahtjevi, `Z-…`). Entschieden von Leo.

## Bitte im Control Center umsetzen

### 1) Neuer Endpunkt (Agent-Brücke, nicht Kundenpanel)
```
POST /api/agent/v1/tickets/:ref/reply    Body: { reply: string }   (1–2000 Zeichen)
```
- Erlaubt für: Störungen im Stand `reported|in_progress`; Anfragen im Stand
  `sent|offered|accepted` mit noch offener Arbeit (`work != done`).
- Legt die Nachricht als **ApexStack in das Gespräch zum Ticket** (sichtbar im Kundenpanel,
  in der Greška- bzw. Zahtjev/Dodaci-Karte), **ohne** den Stand zu ändern.
- Verlauf: `{ by:'agent', type:'reply', text, at }`.
- Antwort: `200` + `AgentTicket`; geschlossenes Ticket (`resolved`/`rejected`) → `409`.
- `Idempotency-Key` wie bei `/api/portal/v1`.

### 2) Zwei-Wege
Der Kunde kann im Panel in derselben Karte antworten. Seine Antwort steht als
`{ by:'customer', type:'reply', text, at }` im Verlauf; Claude liest sie über `GET /tickets/:ref`.
Leo bekommt eine Push bei neuer Kundenantwort.

### 3) Recht
Der bestehende Agent-Schlüssel (`cag_…`, erstellt 24.11.) bekommt zusätzlich das
Chat-Schreibrecht (`tickets.reply`). Sonst unverändert — keine Finanzen, keine
Angebote/Rechnungen/Preise, kein Zugriff auf den allgemeinen Kunden-Chat (Abschnitt 4)
außerhalb eines Tickets.

### 4) Panel
In der Greška-Karte UND der Dodaci/Zahtjev-Karte einen Nachrichten-Faden anzeigen
(ApexStack-Antworten + Kunden-Antworten), analog zum bestehenden Stepper.

## Nicht anfassen
- Preis/Angebot/Annahme bei Anfragen → bleibt bei Leo in der App.
- „Riješeno"/Stand setzt Claude nur mit Leos ausdrücklichem Ja.

## Offene Umsetzungsfrage (16.5)
Eigener Faden je Ticket, oder bestehender Kunden-Chat mit Ticket-Verweis — eure Wahl.
Wichtig ist nur, dass Claude die Kundenantwort über `GET /tickets/:ref` (Verlauf) sieht.
