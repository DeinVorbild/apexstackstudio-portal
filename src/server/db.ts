import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { dbPath } from "./env";

/**
 * SQLite-Datei des Panels: Benutzer (mit verschlüsseltem Kundenschlüssel), Sitzungen,
 * Passwort-Reset, Fehlversuche, Protokoll.
 * KEINE Fachdaten – die kommen ausschließlich aus dem Control Center (src/server/data).
 * Zeitangaben sind Millisekunden seit 1970 (UTC).
 */

const MIGRATIONS: ReadonlyArray<{ id: number; name: string; sql: string }> = [
  {
    id: 1,
    name: "grundtabellen",
    sql: `
      CREATE TABLE users (
        id              TEXT PRIMARY KEY,
        cc_user_id      TEXT NOT NULL UNIQUE,
        email           TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
        name            TEXT NOT NULL,
        password_hash   TEXT NOT NULL,
        key_ciphertext  TEXT NOT NULL,
        key_last4       TEXT NOT NULL,
        customer_number TEXT NOT NULL,
        customer_name   TEXT NOT NULL,
        language        TEXT NOT NULL CHECK (language IN ('me', 'en', 'de')),
        created_at      INTEGER NOT NULL,
        last_login_at   INTEGER,
        disabled_at     INTEGER
      );

      CREATE TABLE sessions (
        token_hash   TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        created_at   INTEGER NOT NULL,
        expires_at   INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        user_agent   TEXT
      );
      CREATE INDEX sessions_user ON sessions (user_id);
      CREATE INDEX sessions_expires ON sessions (expires_at);

      CREATE TABLE password_resets (
        token_hash TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at    INTEGER
      );
      CREATE INDEX password_resets_user ON password_resets (user_id);

      CREATE TABLE login_attempts (
        key TEXT NOT NULL,
        at  INTEGER NOT NULL
      );
      CREATE INDEX login_attempts_key_at ON login_attempts (key, at);

      CREATE TABLE audit (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        at      INTEGER NOT NULL,
        user_id TEXT,
        action  TEXT NOT NULL,
        detail  TEXT
      );
      CREATE INDEX audit_at ON audit (at);
      CREATE INDEX audit_user ON audit (user_id);
    `,
  },
  {
    id: 2,
    name: "eingeloeste_einladungen",
    // Das Control Center löscht eine Einladung beim Einlösen – danach ist ein benutzter Link dort
    // nicht von einem falschen zu unterscheiden. Das Panel merkt sich deshalb selbst (nur als SHA-256),
    // welche Links hier eingelöst wurden, und zeigt dafür eine eigene Seite.
    sql: `
      CREATE TABLE used_invitations (
        token_hash TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        used_at    INTEGER NOT NULL
      );
      CREATE INDEX used_invitations_user ON used_invitations (user_id);
    `,
  },
];

type Handle = { file: string; db: Database.Database };
const store = globalThis as typeof globalThis & { __apexPortalDb?: Handle };

function migrate(db: Database.Database): void {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)",
  );
  const applied = new Set(
    (db.prepare("SELECT id FROM schema_migrations").all() as Array<{ id: number }>).map((r) => r.id),
  );
  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) continue;
    db.transaction(() => {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)").run(m.id, m.name, Date.now());
    })();
  }
}

function open(file: string): Database.Database {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.pragma("synchronous = NORMAL");
  migrate(db);
  // Aufräumen beim Start: Abgelaufenes braucht niemand mehr.
  const now = Date.now();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  db.prepare("DELETE FROM password_resets WHERE expires_at <= ?").run(now - 24 * 3600_000);
  db.prepare("DELETE FROM login_attempts WHERE at <= ?").run(now - 24 * 3600_000);
  return db;
}

/** Offene Verbindung (eine je Prozess; im Entwicklungsmodus über Neuladen hinweg dieselbe). */
export function db(): Database.Database {
  const file = dbPath();
  const current = store.__apexPortalDb;
  if (current && current.file === file && current.db.open) return current.db;
  if (current?.db.open) current.db.close();
  const handle: Handle = { file, db: open(file) };
  store.__apexPortalDb = handle;
  return handle.db;
}

/** Nur für Tests und Skripte. */
export function closeDb(): void {
  const current = store.__apexPortalDb;
  if (current?.db.open) current.db.close();
  store.__apexPortalDb = undefined;
}
