import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, vi } from "vitest";

/**
 * Jede Testdatei bekommt ihren eigenen Ordner: Datenbank, Beispieldaten und Postausgang sind
 * frisch und von der Entwicklung (.data/) getrennt. Nichts geht nach außen: Beispieldaten an,
 * Mail-Treiber „file“.
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apex-portal-test-"));

process.env.PORTAL_DB_PATH = path.join(dir, "portal.db");
process.env.PORTAL_ORIGIN = "http://localhost:3020";
process.env.PORTAL_TRUST_PROXY = "0";
process.env.APEX_CC_MOCK = "1";
process.env.APEX_CC_MOCK_PATH = path.join(dir, "mock.json");
process.env.APEX_CC_KEY_SECRET = randomBytes(32).toString("base64");
process.env.MAIL_DRIVER = "file";
process.env.MAIL_OUTBOX_DIR = path.join(dir, "outbox");
delete process.env.APEX_CC_MOCK_CASE;
delete process.env.APEX_CC_URL;
delete process.env.APEX_CC_SERVICE_KEY;

afterEach(() => {
  vi.useRealTimers();
  delete process.env.APEX_CC_MOCK_CASE;
});

afterAll(async () => {
  const { closeDb } = await import("@/server/db");
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});
