/**
 * Legt in den Beispieldaten eine Einladung an und gibt den Registrierungslink aus – so, wie ihn
 * später das Control Center per E-Mail verschickt.
 *
 *   npm run mock:invite -- --customer test
 *   npm run mock:invite -- --customer zweiter
 *   npm run mock:invite -- --customer test --email ana@example.com --name "Ana Test"
 *   npm run mock:invite -- --customer test --expired      (zum Ausprobieren der Fehlerseite)
 */
import { createMockInvitation } from "../src/server/cc/mock/adapter";
import { MOCK_CUSTOMERS, isMockCustomerKey } from "../src/server/cc/mock/sample";
import { publicBaseUrl } from "../src/server/env";
import { argFlag, argValue, loadEnvFiles } from "./env";

loadEnvFiles();

const customer = argValue("customer") ?? "test";
if (!isMockCustomerKey(customer)) {
  console.error(`Unbekannter Beispielkunde „${customer}“. Möglich: ${Object.keys(MOCK_CUSTOMERS).join(", ")}`);
  process.exit(1);
}

const def = MOCK_CUSTOMERS[customer];
const email = argValue("email") ?? def.invite.email;
const name = argValue("name") ?? def.invite.name;
const token = createMockInvitation(customer, {
  email,
  name,
  ttlMs: argFlag("expired") ? -60_000 : undefined,
});

console.log(`Einladung für ${def.customer.name} (${def.customer.number}), Sprache ${def.customer.language}`);
console.log(`E-Mail der eingeladenen Person: ${email}`);
console.log(argFlag("expired") ? "Schon abgelaufen (Test der Fehlerseite)." : "Gültig 14 Tage, einmal einlösbar.");
console.log("");
console.log(`${publicBaseUrl()}/registracija?t=${token}`);
