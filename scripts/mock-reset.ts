/**
 * Setzt die Beispieldaten auf den Anfangsstand zurück (Einladungen, Panel-Benutzer, Chat, Dateien,
 * angenommene Angebote samt Rechnungen, Freigaben, Anfragen aus „Dodaci“, Fehlermeldungen).
 *
 *   npm run mock:reset             nur die Beispieldaten (.data/mock.json, .data/mock-files/)
 *   npm run mock:reset -- --all    zusätzlich die Datenbank des Panels und den Postausgang
 *
 * Achtung: Nach einem Zurücksetzen ohne --all passen die Konten im Panel nicht mehr zu den
 * Beispieldaten (ihr Schlüssel ist dort unbekannt). Die Anmeldung wird dann abgelehnt – also
 * entweder --all nehmen oder sich über eine neue Einladung registrieren.
 */
import fs from "node:fs";
import { resetMockState } from "../src/server/cc/mock/store";
import { dbPath, mail, mockStatePath } from "../src/server/env";
import { argFlag, loadEnvFiles } from "./env";

loadEnvFiles();

resetMockState();
console.log(`Beispieldaten zurückgesetzt: ${mockStatePath()}`);

if (argFlag("all")) {
  const file = dbPath();
  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(`${file}${suffix}`, { force: true });
  fs.rmSync(mail().outboxDir, { recursive: true, force: true });
  console.log(`Datenbank des Panels gelöscht: ${file}`);
  console.log(`Postausgang geleert: ${mail().outboxDir}`);
  console.log("Einen laufenden Server bitte neu starten.");
}
