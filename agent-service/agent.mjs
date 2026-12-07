#!/usr/bin/env node
// agent.mjs — Agent-Dienst der Ticket-Brücke.
// Erkennt neue Kundennachrichten, entwirft eine Antwort und
//   - mode=live: schickt sie dem Kunden in den Ticket-Chat (POST /reply, braucht CC Fassung 12)
//   - mode=dry : legt sie als interne Notiz ab (nur Leo sieht sie) — sicherer Vorlauf
// Befehle:  status | preview <ref> | once | run   [--no-llm]
//   status   zeigt die Einstellungen (ohne Schlüsselwerte)
//   preview  zeigt NUR den Entwurf für ein Ticket (sendet nichts, keine Notiz, kein Statuswechsel)
//   once     eine Runde (zum Testen)
//   run      Dauerbetrieb (für systemd)
//   --no-llm entwirft NICHT übers Modell (Platzhalter) — Test ohne API-Kosten
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { cfg, assertReady, redactedStatus } from "./config.mjs";
import * as cc from "./cc.mjs";
import { draftReply } from "./brain.mjs";

const args = process.argv.slice(2);
const cmd = args.find((a) => !a.startsWith("--")) || "run";
const noLlm = args.includes("--no-llm");

const log = (obj) => console.log(JSON.stringify({ at: new Date().toISOString(), ...obj }));

function loadState() {
  try { return JSON.parse(readFileSync(cfg.statePath, "utf8")); } catch { return { seen: {} }; }
}
function saveState(s) {
  try { mkdirSync(dirname(cfg.statePath), { recursive: true }); } catch { /* egal */ }
  writeFileSync(cfg.statePath, JSON.stringify(s, null, 2));
}

// Text, mit dem ein Ticket eröffnet wurde: die ERSTE Kundennachricht steckt in den Feldern,
// nicht im Verlauf. Störung = Titel + Beschreibung (+ Ort); Anfrage = Positionen + Notiz.
function openingText(ticket) {
  if (ticket.kind === "issue") {
    const where = ticket.where ? `Gdje se dešava: ${ticket.where}` : "";
    return [ticket.title, ticket.description, where].filter(Boolean).join("\n").trim();
  }
  const items = Array.isArray(ticket.items)
    ? ticket.items.map((it) => (typeof it === "string" ? it : it.title || it.code)).filter(Boolean).join(", ")
    : "";
  return [items, ticket.note].filter(Boolean).join("\n").trim();
}

// Neueste unbeantwortete Kundeneingabe als { at, text }. Haben wir (agent/apexstack) zuletzt
// geschrieben → nichts Neues. Eine Kundennachricht mit Text zählt direkt; der Eröffnungs-Eintrag
// ("created") ohne Text liefert den Eröffnungstext aus den Feldern – sonst bliebe die erste
// Nachricht (das Ticket selbst) für immer unbeantwortet.
function pendingCustomerInput(ticket) {
  const h = ticket.history || [];
  for (let i = h.length - 1; i >= 0; i--) {
    const e = h[i];
    if (e.by === "agent" || e.by === "apexstack") return null;
    if (e.by === "customer") {
      if (e.text) return { at: e.at, text: e.text };
      if (e.type === "created") {
        const text = openingText(ticket);
        if (text) return { at: e.at, text };
      }
      // Kunden-Eintrag ohne Text (z. B. reine Statusänderung) → weiter zurückschauen
    }
  }
  return null;
}

async function onePass() {
  const state = loadState();
  const open = await cc.listOpen();
  let acted = 0;
  for (const row of open) {
    const ticket = await cc.getTicket(row.ref);
    const msg = pendingCustomerInput(ticket);
    if (!msg) continue;
    const seenKey = `${ticket.ref}@${msg.at}`;
    if (state.seen[ticket.ref] === seenKey) continue; // diese Nachricht schon bearbeitet

    let draft;
    try {
      draft = noLlm
        ? `[STUB] Pozdrav! Primili smo tvoju poruku uz ${ticket.ref}. Javićemo se uskoro. — ApexStack`
        : await draftReply(ticket, msg.text);
    } catch (e) {
      log({ ref: ticket.ref, error: "draft_failed", detail: String(e.message || e) });
      continue;
    }

    try {
      if (cfg.mode === "live") {
        await cc.postReply(ticket.ref, draft);
        log({ ref: ticket.ref, action: "reply_sent", chars: draft.length });
      } else {
        await cc.postNote(ticket.ref, "ENTWURF (dry) der Auto-Antwort:\n" + draft);
        log({ ref: ticket.ref, action: "draft_noted", chars: draft.length });
      }
    } catch (e) {
      log({ ref: ticket.ref, error: "post_failed", detail: String(e.message || e) });
      continue; // State NICHT setzen → beim nächsten Lauf erneut versuchen
    }

    state.seen[ticket.ref] = seenKey;
    saveState(state);
    acted++;
  }
  return acted;
}

async function main() {
  if (cmd === "status") { console.log(JSON.stringify(redactedStatus(), null, 2)); return; }
  assertReady({ needAnthropic: !noLlm });

  if (cmd === "preview") {
    const refArg = args.filter((a) => !a.startsWith("--"))[1];
    if (!refArg) { console.error("Nutze: preview <ref>  (zeigt den Entwurf, sendet nichts)"); process.exit(1); }
    const ticket = await cc.getTicket(refArg);
    const pending = pendingCustomerInput(ticket);
    const fallback = [...(ticket.history || [])].reverse().find((e) => e.by === "customer" && e.text);
    const customerText = (pending && pending.text) || (fallback && fallback.text) || openingText(ticket);
    if (!customerText) { console.error(`Keine Kundennachricht/Beschreibung in ${refArg}.`); process.exit(1); }
    const draft = noLlm ? "[STUB-Entwurf]" : await draftReply(ticket, customerText);
    console.log(`── Ticket ${refArg} (${ticket.kind}, ${ticket.status}) ──`);
    console.log("Kunde: " + customerText);
    console.log("── Entwurf der Auto-Antwort (NICHT gesendet) ──");
    console.log(draft);
    return;
  }

  if (cmd === "once") { const n = await onePass(); log({ pass: "once", acted: n }); return; }

  if (cmd === "run") {
    log({ start: "agent", ...redactedStatus() });
    for (;;) {
      try { await onePass(); }
      catch (e) { log({ error: "pass_failed", detail: String(e.message || e) }); }
      await new Promise((r) => setTimeout(r, cfg.pollSeconds * 1000));
    }
  }

  console.error(`Unbekannter Befehl: ${cmd}. Nutze: status | preview <ref> | once | run  [--no-llm]`);
  process.exit(1);
}

main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
