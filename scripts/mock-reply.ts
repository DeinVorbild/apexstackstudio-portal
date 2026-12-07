/**
 * Spielt in den Beispieldaten eine Antwort von ApexStack („Leo“) in das Gespräch eines Kunden ein –
 * so, als hätte Leo in der Control-Center-App geantwortet. Der laufende Server zeigt sie beim
 * nächsten Abholen (bei offenem Chat nach höchstens 5 s, sonst zählt die Ungelesen-Marke hoch).
 *
 *   npm run mock:reply -- --customer test "Stiže odgovor."
 *   … --customer zweiter "Guten Tag!"
 *   … --customer test --count 60          60 Antworten über die letzten Tage (zum Ausprobieren von „ältere laden“)
 *   … --customer test --read              nichts schreiben, nur: ApexStack hat alles gelesen
 *   … --customer test --unread "Text"     antworten, ohne dass die Kunden-Nachrichten als gelesen gelten
 */
import { addMockReply, markMockChatReadByApexStack } from "../src/server/cc/mock/adapter";
import { MOCK_CUSTOMERS, isMockCustomerKey } from "../src/server/cc/mock/sample";
import { argFlag, argValue, loadEnvFiles } from "./env";

loadEnvFiles();

const customer = argValue("customer") ?? "test";
if (!isMockCustomerKey(customer)) {
  console.error(`Unbekannter Beispielkunde „${customer}“. Möglich: ${Object.keys(MOCK_CUSTOMERS).join(", ")}`);
  process.exit(1);
}

/** Text = alles, was weder Schalter noch Wert eines Schalters ist. */
function positional(): string {
  const args = process.argv.slice(2);
  const withValue = new Set(["--customer", "--count"]);
  const words: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (withValue.has(arg)) {
      i += 1;
      continue;
    }
    if (arg.startsWith("--")) continue;
    words.push(arg);
  }
  return words.join(" ").trim();
}

const def = MOCK_CUSTOMERS[customer];
const text = positional();

if (argFlag("read")) {
  const upTo = markMockChatReadByApexStack(customer);
  console.log(`${def.customer.name}: ApexStack hat gelesen bis Nachricht ${upTo ?? "–"}.`);
  process.exit(0);
}

const count = Number(argValue("count") ?? "1");
if (!Number.isInteger(count) || count < 1 || count > 500) {
  console.error("--count: eine ganze Zahl von 1 bis 500");
  process.exit(1);
}
if (count === 1 && !text) {
  console.error('Text fehlt. Beispiel: … scripts/mock-reply.ts --customer test "Stiže odgovor."');
  process.exit(1);
}

const markRead = !argFlag("unread");
if (count === 1) {
  const message = addMockReply(customer, text, { markRead });
  console.log(`Antwort ${message.id} für ${def.customer.name} eingespielt (${message.authorName}): ${message.text}`);
} else {
  // gleichmäßig über die letzten Tage verteilt, die jüngste vor einer Minute – so entstehen Tagestrenner
  const now = Date.now();
  const step = Math.max(60_000, Math.floor((4 * 86_400_000) / count));
  let last = "";
  for (let i = 0; i < count; i++) {
    const at = now - (count - i) * step;
    last = addMockReply(customer, `${text || "Poruka"} ${i + 1}`, { markRead, at }).id;
  }
  console.log(`${count} Antworten für ${def.customer.name} eingespielt (letzte Kennung ${last}).`);
}
