// config.mjs — Einstellungen aus der Umgebung.
// Auf dem Server liefert systemd sie über EnvironmentFile=/etc/apex-agent/env.
// Schlüssel werden NIE geloggt oder ausgegeben (nur "gesetzt"/"FEHLT").
import { readFileSync } from "node:fs";

// Beim lokalen Start (ohne systemd) optional eine KEY=VALUE-Datei nachladen.
function fromEnvFile(path) {
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
  } catch { /* Datei fehlt → nur echte Umgebung nutzen */ }
}
fromEnvFile(process.env.APEX_AGENT_ENV_FILE || "/etc/apex-ticket-agent/env");

export const cfg = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  agentKey: process.env.APEX_CC_AGENT_KEY || "",                 // cag_… (Ticket-Brücke)
  ccUrl: process.env.APEX_CC_AGENT_URL || "http://127.0.0.1:4100/api/agent/v1",
  model: process.env.APEX_AGENT_MODEL || "claude-sonnet-5-5",
  pollSeconds: Number(process.env.APEX_AGENT_POLL || "30"),
  mode: process.env.APEX_AGENT_MODE || "dry",                   // dry = nur interne Notiz; live = Antwort an Kunden
  statePath: process.env.APEX_AGENT_STATE || "/var/lib/apex-ticket-agent/state.json",
  mock: process.env.APEX_AGENT_MOCK === "1",
  maxReplyChars: 2000,
};

export function assertReady({ needAnthropic = true } = {}) {
  const miss = [];
  if (!cfg.mock) {
    if (!cfg.agentKey) miss.push("APEX_CC_AGENT_KEY (cag_…)");
    if (needAnthropic && !cfg.anthropicKey) miss.push("ANTHROPIC_API_KEY");
  }
  if (miss.length) throw new Error("Fehlende Einstellungen: " + miss.join(", "));
}

// Niemals Schlüsselwerte ausgeben – nur, ob sie da sind.
export function redactedStatus() {
  return {
    ccUrl: cfg.ccUrl, model: cfg.model, mode: cfg.mode,
    pollSeconds: cfg.pollSeconds, mock: cfg.mock, statePath: cfg.statePath,
    anthropicKey: cfg.anthropicKey ? "gesetzt" : "FEHLT",
    agentKey: cfg.agentKey ? "gesetzt" : "FEHLT",
  };
}
