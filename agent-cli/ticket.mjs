#!/usr/bin/env node
// Ticket-Befehl für Claude – Mac-Seite der "Ticket-Brücke" (Abschnitt 16 VORGABE / Abschnitt 7 KUNDENPANEL-SCHNITTSTELLE).
// Leo sagt "schau dir G-… an und fix das" / "richte Z-… ein"; Claude liest aus dem Control Center und
// bearbeitet NUR Fehlermeldungen (Stand/Antwort) bzw. den Arbeitsstand angenommener Anfragen.
//
// Echte Schnittstelle (LIVE): https://apex-root.tail65c0b4.ts.net/api/agent/v1  (nur im Tailnet)
//   Schlüssel cag_… im Schlüsselbund "apex-cc-agent" (oder APEX_CC_AGENT_KEY), Header Authorization: Bearer.
// Modus: ECHT wenn ein Schlüssel vorhanden ist; sonst (oder mit --mock) MOCK gegen mock/tickets.json.
//
// Grenzen (fest, Abschnitt 16.2/7): Stand/Antwort NUR Fehlermeldungen (G-…); Anfragen (Z-…) nur Arbeitsstand `work`,
//   NIE Angebot/Preis/Rechnung/Ablehnung; "resolved" verlangt --live; "rejected" verlangt --reply; keine Benutzer, kein Löschen.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
const MOCK_FILE = join(HERE, "mock", "tickets.json");
const DEFAULT_BASE = "https://apex-root.tail65c0b4.ts.net/api/agent/v1";

// ---- Schlüssel + Modus -------------------------------------------------
function keychainKey() {
  try {
    return execFileSync("security", ["find-generic-password", "-s", "apex-cc-agent", "-w"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim() || null;
  } catch { return null; }
}
const BASE = (process.env.APEX_CC_AGENT_URL || DEFAULT_BASE).replace(/\/+$/, "");
const KEY = process.env.APEX_CC_AGENT_KEY || keychainKey();

// ---- Farben / Helfer ---------------------------------------------------
const C = { dim: s => `\x1b[2m${s}\x1b[0m`, b: s => `\x1b[1m${s}\x1b[0m`,
  amber: s => `\x1b[33m${s}\x1b[0m`, green: s => `\x1b[32m${s}\x1b[0m`, red: s => `\x1b[31m${s}\x1b[0m` };
function die(msg) { console.error(C.red("✗ ") + msg); process.exit(1); }
function sevMark(s) { return s === "blocking" ? C.red("● blokira") : s === "annoying" ? C.amber("● smeta") : s === "minor" ? C.dim("● sitnica") : ""; }
const fileLabel = f => `${f.name} (${f.fileId ?? f.id})`;
const itemLabel = it => (typeof it === "string" ? it : (it.title ?? it.code));

let REAL = false; // wird in main() gesetzt (nach Flag-Auswertung)

// ---- MOCK --------------------------------------------------------------
function mockLoad() { return JSON.parse(readFileSync(MOCK_FILE, "utf8")); }
function mockSave(db) { writeFileSync(MOCK_FILE, JSON.stringify(db, null, 2) + "\n"); }
function mockFind(db, ref) { return db.tickets.find(t => t.ref.toLowerCase() === ref.toLowerCase()); }

// ---- ECHT (/api/agent/v1) ---------------------------------------------
async function api(method, path, body) {
  if (!KEY) die("Kein Schlüssel. Im Control Center erzeugen → Schlüsselbund 'apex-cc-agent'. Oder --mock für offline.");
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        ...(method === "POST" ? { "Idempotency-Key": randomUUID() } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
      signal: ctrl.signal,
    });
    if (res.status === 401) die("401 – Schlüssel abgelehnt. Im Control Center neu erzeugen (Einstellungen → Sicherheit).");
    if (res.status === 403) die("403 – diese Aktion passt nicht zu dieser Art Ticket (z. B. Stand bei einer Anfrage).");
    if (res.status === 404) die("404 – Ticket unbekannt oder außerhalb der Begrenzung.");
    if (res.status === 409) die("409 – Stand schon gesetzt / Übergang nicht erlaubt.");
    if (!res.ok) die(`${res.status} vom Control Center.`);
    const ct = res.headers.get("content-type") || "";
    return ct.includes("json") ? res.json() : res.text();
  } catch (e) {
    if (e.name === "AbortError") die("Zeitlimit (10 s) – Control Center nicht erreichbar. Bist du im Tailnet?");
    die("Netzfehler: " + e.message + "  (Tailnet aktiv?)");
  } finally { clearTimeout(to); }
}

// ---- Befehle -----------------------------------------------------------
async function cmdMe() {
  const me = await api("GET", "/me");
  console.log(C.green("✓ Schlüssel gültig."));
  console.log(`  Name: ${me.name}   …${me.last4 ?? ""}`);
  if (me.customerId) console.log(`  Begrenzt auf Kunde: ${me.customerId}`);
  if (me.rights) console.log(`  Rechte: ${Array.isArray(me.rights) ? me.rights.join(", ") : me.rights}`);
}

function openFilter(t) {
  if (t.kind === "request") return ["sent", "offered", "accepted"].includes(t.status) && t.work !== "done";
  return ["reported", "in_progress"].includes(t.status);
}
async function cmdList(flags) {
  let items;
  if (REAL) {
    const q = new URLSearchParams({ state: flags.all ? "all" : "open" });
    if (flags.project) q.set("projectId", flags.project);
    items = (await api("GET", `/tickets?${q}`)).items;
  } else {
    let t = mockLoad().tickets;
    if (!flags.all) t = t.filter(openFilter);
    if (flags.project) t = t.filter(x => x.project.id === flags.project);
    const rank = s => (s === "blocking" ? 0 : s === "annoying" ? 1 : s === "minor" ? 2 : 3);
    items = t.sort((a, b) => rank(a.severity) - rank(b.severity));
  }
  if (!items.length) { console.log(C.dim("Keine offenen Tickets.")); return; }
  for (const t of items) {
    const kind = t.kind === "issue" ? C.amber("GREŠKA") : C.b("ZAHTJEV");
    const work = t.work && t.work !== "open" ? C.dim(` [${t.work}]`) : "";
    console.log(`${C.b(t.ref)}  ${kind}  ${sevMark(t.severity)}${work}`);
    console.log(`   ${t.title}`);
    console.log(`   ${C.dim(`${t.project.name} · ${t.customer.name} · ${t.status}`)}\n`);
  }
}

async function cmdShow(ref) {
  const t = REAL ? await api("GET", `/tickets/${ref}`) : mockFind(mockLoad(), ref);
  if (!t) die(`Kein Ticket ${ref}.`);
  console.log(C.b(`${t.ref}  ${t.kind === "issue" ? "Fehlermeldung" : "Anfrage"}`));
  console.log(`${t.project.name} · ${t.customer.name}`);
  console.log(`Stand: ${t.status}${t.work ? "  work:" + t.work : ""}${t.severity ? "  " + sevMark(t.severity) : ""}\n`);
  if (t.title) console.log(C.b("Titel: ") + t.title);
  if (t.description) console.log(C.b("Opis: ") + t.description);
  if (t.where) console.log(C.b("Gdje: ") + t.where);
  if (t.items?.length) console.log(C.b("Stavke: ") + t.items.map(itemLabel).join(", "));
  if (t.note) console.log(C.b("Napomena kupca: ") + t.note);
  if (t.files?.length) console.log(C.b("Prilozi: ") + t.files.map(fileLabel).join(", "));
  if (t.offerNumber) console.log(C.dim("Ponuda: " + t.offerNumber));
  if (t.history?.length) {
    console.log("\n" + C.b("Verlauf:"));
    for (const h of t.history) {
      const who = h.by === "agent" ? "Claude" : h.by === "apexstack" ? "ApexStack/Leo" : "Kunde";
      console.log(`  ${C.dim(h.at)}  ${who} · ${h.type}${h.status ? " → " + h.status : ""}${h.text ? ": " + h.text : ""}`);
    }
  }
  if (t.kind === "issue")
    console.log(C.dim("\nNächstes: `ticket status " + t.ref + " in_progress`  bzw.  `… resolved --live --reply \"…\"`"));
  else
    console.log(C.amber("\nHinweis: Anfrage (Z-…). Angebot/Preis/Ablehnung bleiben bei Leo. Erlaubt ist nur `ticket work " + t.ref + " in_progress|done`."));
}

async function cmdNote(ref, text) {
  if (!text) die("Text fehlt. `ticket note " + ref + " \"was getan wurde\"`");
  if (text.length > 4000) die("Notiz zu lang (max. 4000 Zeichen).");
  if (REAL) await api("POST", `/tickets/${ref}/notes`, { text });
  else {
    const db = mockLoad(); const t = mockFind(db, ref); if (!t) die(`Kein Ticket ${ref}.`);
    t.history.push({ at: new Date().toISOString(), by: "agent", type: "note", status: null, text });
    t.updatedAt = new Date().toISOString(); mockSave(db);
  }
  console.log(C.green("✓ Interne Notiz gespeichert") + C.dim(" (nur Leo sieht sie, der Kunde nie, keine Push)."));
}

async function cmdStatus(ref, status, flags) {
  const allowed = ["in_progress", "resolved", "rejected"];
  if (!allowed.includes(status)) die("Stand muss sein: " + allowed.join(" | "));
  const current = REAL ? await api("GET", `/tickets/${ref}`) : mockFind(mockLoad(), ref);
  if (!current) die(`Kein Ticket ${ref}.`);
  if (current.kind !== "issue")
    die("Das ist eine Anfrage (Z-…). Stand/Angebot/Preis bleiben bei Leo. Nur `ticket work` ist erlaubt (Abschnitt 7).");
  if (status === "rejected" && !flags.reply) die("`rejected` braucht eine Begründung an den Kunden: --reply \"…\"");
  if (status === "resolved" && !flags.live)
    die("`resolved` = \"Riješeno\" nur wenn die Behebung WIRKLICH live ist und du zugestimmt hast. Dann mit --live.");
  if (flags.reply && flags.reply.length > 2000) die("Antwort zu lang (max. 2000 Zeichen).");
  if (flags.reply) {
    console.log(C.amber("↪ Antwort geht an den Kunden (E-Mail, als ApexStack). Zeig sie Leo vorher:"));
    console.log("   \"" + flags.reply + "\"");
  }
  if (REAL) {
    const r = await api("POST", `/tickets/${ref}/status`, { status, ...(flags.reply ? { reply: flags.reply } : {}) });
    console.log(C.green(`✓ Stand gesetzt: ${status}`) + C.dim(`  (E-Mail: ${r.mailed ?? 0} ok, ${r.mailFailed ?? 0} fehlgeschlagen)`));
  } else {
    const db = mockLoad(); const t = mockFind(db, ref);
    t.status = status; t.updatedAt = new Date().toISOString();
    t.history.push({ at: t.updatedAt, by: "agent", type: "status", status, text: flags.reply || null });
    mockSave(db);
    console.log(C.green(`✓ Stand gesetzt: ${status}`) + C.dim("  [MOCK]"));
  }
  console.log(C.dim("→ Leo bekommt eine Push."));
}

async function cmdReply(ref, text) {
  // Antwort an den Kunden über den Panel-Chat zum Ticket, OHNE Statuswechsel
  // (Vorgabe Fassung 12 / Abschnitt 16.3 POST /tickets/:ref/reply). Gilt für G-… UND Z-….
  if (!text) die("Text fehlt. `ticket reply " + ref + " \"Rückfrage an den Kunden\"`");
  if (text.length > 2000) die("Antwort zu lang (max. 2000 Zeichen).");
  const current = REAL ? await api("GET", `/tickets/${ref}`) : mockFind(mockLoad(), ref);
  if (!current) die(`Kein Ticket ${ref}.`);
  const open = current.kind === "issue"
    ? ["reported", "in_progress"].includes(current.status)
    : ["sent", "offered", "accepted"].includes(current.status) && current.work !== "done";
  if (!open)
    die("Antwort nur bei offenem Ticket. Geschlossen → Leo schreibt im CC-Chat.");
  console.log(C.amber("↪ Antwort geht als ApexStack in den Panel-Chat des Tickets. Zeig sie Leo vorher:"));
  console.log("   \"" + text + "\"");
  if (REAL) {
    const r = await api("POST", `/tickets/${ref}/reply`, { reply: text });
    console.log(C.green("✓ Antwort in den Chat gelegt") + C.dim(`  (Verlauf: ${r?.history?.length ?? "?"} Einträge)`));
  } else {
    const db = mockLoad(); const t = mockFind(db, ref);
    t.updatedAt = new Date().toISOString();
    t.history.push({ at: t.updatedAt, by: "agent", type: "reply", status: null, text });
    mockSave(db);
    console.log(C.green("✓ Antwort in den Chat gelegt") + C.dim("  [MOCK]"));
  }
  console.log(C.dim("→ Kunde antwortet im Panel (siehst du mit `show`), Leo bekommt eine Push. (Endpunkt /reply + Chat-Recht baut das Control Center, Vorgabe Fassung 12.)"));
}

async function cmdWork(ref, work, flags) {
  const allowed = ["open", "in_progress", "done"];
  if (!allowed.includes(work)) die("work muss sein: " + allowed.join(" | "));
  const current = REAL ? await api("GET", `/tickets/${ref}`) : mockFind(mockLoad(), ref);
  if (!current) die(`Kein Ticket ${ref}.`);
  if (current.kind !== "request") die("`work` gibt es nur für Anfragen (Z-…). Für Fehlermeldungen nimm `ticket status`.");
  if (current.status !== "accepted") die("Arbeitsstand nur für angenommene Anfragen (status = accepted).");
  if (work === "done" && !flags.live)
    die("`done` nur, wenn die Arbeit WIRKLICH live ist und Leo zugestimmt hat. Dann mit --live.");
  if (REAL) await api("POST", `/tickets/${ref}/work`, { work });
  else {
    const db = mockLoad(); const t = mockFind(db, ref);
    t.work = work; t.updatedAt = new Date().toISOString();
    t.history.push({ at: t.updatedAt, by: "agent", type: "work", status: work, text: null });
    mockSave(db);
  }
  console.log(C.green(`✓ Arbeitsstand gesetzt: ${work}`) + (REAL ? "" : C.dim("  [MOCK]")));
  console.log(C.dim("→ Leo bekommt eine Push (keine E-Mail an den Kunden)."));
}

function help() {
  console.log(`${C.b("ticket")} – Ticket-Brücke für Claude (${REAL ? C.green("ECHT: " + BASE) : C.amber("MOCK (offline)")})

  ${C.b("ticket me")}                                 Schlüssel prüfen (GET /me)
  ${C.b("ticket list")} [--all] [--project <uuid>]    offene Tickets (Fehler zuerst)
  ${C.b("ticket show")} <ref>                         ein Ticket im Detail (G-… / Z-…)
  ${C.b("ticket note")} <ref> "<text>"                interne Notiz (nur Leo)
  ${C.b("ticket reply")} <ref> "<text>"               Rückfrage/Antwort an den Kunden über den Panel-Chat (G-… und Z-…, ohne Statuswechsel)
  ${C.b("ticket status")} <G-ref> <in_progress|resolved|rejected> [--reply "…"] [--live]   nur Fehlermeldungen
  ${C.b("ticket work")} <Z-ref> <open|in_progress|done> [--live]                           nur angenommene Anfragen

  Flag --mock erzwingt offline. Grenzen: Anfragen → nur work; resolved/done → --live; rejected → --reply.`);
}

// ---- Argumente / main --------------------------------------------------
function parse(argv) {
  const pos = []; const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--all") flags.all = true;
    else if (a === "--live") flags.live = true;
    else if (a === "--mock") flags.mock = true;
    else if (a === "--project") flags.project = argv[++i];
    else if (a === "--reply") flags.reply = argv[++i];
    else pos.push(a);
  }
  return { pos, flags };
}

const { pos, flags } = parse(process.argv.slice(2));
REAL = !flags.mock && Boolean(KEY);
const [cmd, a1, a2] = pos;
try {
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") help();
  else if (cmd === "me") await cmdMe();
  else if (cmd === "list") await cmdList(flags);
  else if (cmd === "show") { if (!a1) die("ref fehlt: `ticket show G-2026-0031`"); await cmdShow(a1); }
  else if (cmd === "note") await cmdNote(a1, a2);
  else if (cmd === "reply") { if (!a1) die("`ticket reply <ref> \"<text>\"`"); await cmdReply(a1, a2); }
  else if (cmd === "status") { if (!a1 || !a2) die("`ticket status <G-ref> <stand>`"); await cmdStatus(a1, a2, flags); }
  else if (cmd === "work") { if (!a1 || !a2) die("`ticket work <Z-ref> <open|in_progress|done>`"); await cmdWork(a1, a2, flags); }
  else die(`Unbekannter Befehl "${cmd}". \`ticket help\` zeigt die Liste.`);
} catch (e) { die(e.message); }
