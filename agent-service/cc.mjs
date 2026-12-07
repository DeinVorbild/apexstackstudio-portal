// cc.mjs — dünner Client für die Ticket-Brücke /api/agent/v1 (lesen + reply + note).
// Mit --mock (APEX_AGENT_MOCK=1) liest/schreibt er dieselbe Datei wie der CLI-Befehl,
// damit sich der ganze Ablauf offline und ohne echte Kundendaten testen lässt.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { cfg } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MOCK_FILE = join(HERE, "..", "agent-cli", "mock", "tickets.json");

async function api(method, path, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(cfg.ccUrl + path, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.agentKey}`,
        "Content-Type": "application/json",
        ...(method === "POST" ? { "Idempotency-Key": randomUUID() } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}`);
    return res.status === 204 ? null : await res.json();
  } finally { clearTimeout(timer); }
}

const mockLoad = () => JSON.parse(readFileSync(MOCK_FILE, "utf8"));
const mockSave = (db) => writeFileSync(MOCK_FILE, JSON.stringify(db, null, 2) + "\n");
const isOpen = (t) => t.kind === "issue"
  ? ["reported", "in_progress"].includes(t.status)
  : ["sent", "offered", "accepted"].includes(t.status) && t.work !== "done";

export async function listOpen() {
  if (cfg.mock) return mockLoad().tickets.filter(isOpen);
  return (await api("GET", "/tickets?state=open")).items;
}

export async function getTicket(ref) {
  if (cfg.mock) {
    const t = mockLoad().tickets.find((x) => x.ref === ref);
    if (!t) throw new Error(`Kein Ticket ${ref}`);
    return t;
  }
  return api("GET", `/tickets/${ref}`);
}

// Antwort an den Kunden im Ticket-Chat (Fassung 12). Existiert im CC noch nicht → bis dahin nur Mock/dry.
export async function postReply(ref, reply) {
  if (cfg.mock) {
    const db = mockLoad(); const t = db.tickets.find((x) => x.ref === ref);
    t.updatedAt = new Date().toISOString();
    t.history.push({ at: t.updatedAt, by: "agent", type: "reply", status: null, text: reply });
    mockSave(db); return t;
  }
  return api("POST", `/tickets/${ref}/reply`, { reply });
}

// Interne Notiz – nur Leo sieht sie. Dient im dry-Modus als „Mitlesen" statt echter Kundenantwort.
export async function postNote(ref, text) {
  if (cfg.mock) {
    const db = mockLoad(); const t = db.tickets.find((x) => x.ref === ref);
    t.updatedAt = new Date().toISOString();
    t.history.push({ at: t.updatedAt, by: "agent", type: "note", status: null, text });
    mockSave(db); return t;
  }
  return api("POST", `/tickets/${ref}/notes`, { text });
}
