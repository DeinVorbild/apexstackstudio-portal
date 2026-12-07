/**
 * Spielt in den Beispieldaten Leos Seite der „Dodaci“ – so, als hätte Leo es im Control Center getan.
 * Der laufende Server zeigt jede Änderung beim nächsten Laden von /dodaci.
 *
 *   1. Angebot schicken („Ponudu pošalji“): zu einer Anfrage im Stand „sent“ – sie steht danach auf „offered“.
 *   2. Der Kunde nimmt das Angebot im Panel an – die Anfrage steht auf „accepted“, noch OHNE Rechnung.
 *   3. Rechnung bestätigen („Račun potvrdi“): Erst jetzt entsteht die Rechnung; sie liegt unter „Ponude i računi“.
 *
 *   npm run mock:offer                                  alle Anfragen mit Kennung und Stand zeigen
 *   npm run mock:offer -- Z-9001 12000                  Angebot über 120,00 EUR (Betrag in Cent)
 *   npm run mock:offer -- Z-9001 12000 "Dodatni jezik: engleski"     mit eigenem Titel
 *   npm run mock:offer -- Z-9001 12000 --text "Šta radimo …"         mit Text zum Angebot (\n im Text = neue Zeile)
 *   npm run mock:offer -- Z-9001 --invoice              nach der Annahme: Rechnung bestätigen
 *   npm run mock:offer -- Z-9001 --decline "Kratko objašnjenje."     statt Angebot: ablehnen, mit Antwort
 *
 * Kostenlos:
 *   npm run mock:offer -- Z-9001 4000 --gift            Angebot als Geschenk („Poklon“), regulärer Wert 40,00 EUR
 *   npm run mock:offer -- Z-9001 --gift                 Geschenk ohne Wert
 *   npm run mock:offer -- Z-9001 --free "Kratak odgovor."            ohne Angebot kostenlos annehmen (auch nach eigener Ablehnung)
 *
 * Arbeitsstand einer angenommenen Anfrage (das Feld „Arbeit“ im Eingang):
 *   npm run mock:offer -- Z-9001 --work in_progress     in Arbeit – im Panel „U radu“, bewegt
 *   npm run mock:offer -- Z-9001 --work done            fertig – im Panel „Završeno“ (zurück: --work open)
 */
import {
  acceptMockRequestFree,
  confirmMockInvoice,
  createMockOffer,
  declineMockRequest,
  isMockRequestWork,
  listMockRequests,
  setMockRequestWork,
} from "../src/server/cc/mock/adapter";
import { publicBaseUrl } from "../src/server/env";
import { argFlag, argValue, loadEnvFiles } from "./env";

loadEnvFiles();

/** Angaben ohne Schalter: Kennung, Betrag, Titel. */
function positional(): string[] {
  const args = process.argv.slice(2);
  const words: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--work" || arg === "--text") {
      i += 1;
      continue;
    }
    if (arg === "--decline" || arg === "--free") {
      // die Antwort dahinter gehört zum Schalter – außer es folgt gleich der nächste Schalter
      if (!(args[i + 1] ?? "").startsWith("--")) i += 1;
      continue;
    }
    if (arg.startsWith("--")) continue;
    words.push(arg);
  }
  return words;
}

function money(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2).replace(".", ",")} ${currency}`;
}

const [requestId, amount, ...titleWords] = positional();
// Text zum Angebot: „\n“ in der Eingabe wird zur neuen Zeile
const textArg = (argValue("text") ?? "").replace(/\\n/g, "\n").trim();
const text = textArg ? { description: textArg } : {};

if (!requestId) {
  const all = listMockRequests();
  if (all.length === 0) console.log("Keine Anfragen in den Beispieldaten.");
  for (const { customerName, request } of all) {
    const titles = request.items.map((item) => item.title).join(", ");
    const offer = request.offerNumber ? ` · Angebot ${request.offerNumber}` : "";
    const invoice =
      request.status !== "accepted"
        ? request.gift && request.status === "offered"
          ? " · Geschenk"
          : ""
        : request.gift
          ? " · kostenlos, keine Rechnung"
          : request.invoiceNumber
            ? ` · Rechnung ${request.invoiceNumber}`
            : " · Rechnung steht aus (--invoice)";
    const work = request.work && request.work !== "open" ? ` · Arbeit: ${request.work}` : "";
    console.log(`${request.id.padEnd(8)} ${request.status.padEnd(9)} ${customerName} · ${request.project} · ${titles}${offer}${invoice}${work}`);
  }
  console.log("");
  console.log("Angebot anlegen (nur im Stand „sent“):          npm run mock:offer -- <kennung> <betrag in cent> [titel]");
  console.log("Rechnung bestätigen (nur „accepted“ ohne Rechnung):  npm run mock:offer -- <kennung> --invoice");
  console.log("Ablehnen (nur im Stand „sent“):                 npm run mock:offer -- <kennung> --decline \"antwort\"");
  console.log("Als Geschenk anbieten (nur im Stand „sent“):    npm run mock:offer -- <kennung> [wert in cent] --gift");
  console.log("Ohne Angebot kostenlos annehmen:                npm run mock:offer -- <kennung> --free [\"antwort\"]");
  console.log("Arbeitsstand setzen (nur „accepted“):           npm run mock:offer -- <kennung> --work <open|in_progress|done>");
  process.exit(0);
}

try {
  if (argFlag("work")) {
    const work = argValue("work") ?? "";
    if (!isMockRequestWork(work)) {
      console.error("Arbeitsstand: open, in_progress oder done.");
      process.exit(1);
    }
    const { customerName } = setMockRequestWork(requestId, work);
    console.log(`Anfrage ${requestId} von ${customerName}: Arbeitsstand „${work}“.`);
  } else if (argFlag("invoice")) {
    const { customerName, offerNumber, invoice } = confirmMockInvoice(requestId);
    console.log(`Rechnung ${invoice.number} über ${money(invoice.totalCents, invoice.currency)} zum Angebot ${offerNumber} bestätigt (Anfrage ${requestId} von ${customerName}).`);
    console.log(`Fällig am ${invoice.dueDate}. Im Panel unter „Ponude i računi“ und in der Karte der Anfrage.`);
  } else if (argFlag("free")) {
    const reply = argValue("free") ?? "";
    const { customerName } = acceptMockRequestFree(requestId, reply.startsWith("--") ? "" : reply);
    console.log(`Anfrage ${requestId} von ${customerName} kostenlos angenommen – ohne Angebot, ohne Rechnung.`);
  } else if (argFlag("gift")) {
    if (amount && !/^\d+$/.test(amount)) {
      console.error("Wert: ganze Zahl in Cent, z. B. 4000 für 40,00 EUR – oder weglassen.");
      process.exit(1);
    }
    const title = titleWords.join(" ").trim();
    const { customerName, offer } = createMockOffer(requestId, amount ? Number(amount) : 0, { gift: true, ...(title ? { title } : {}), ...text });
    const value = offer.valueCents ? `, regulärer Wert ${money(offer.valueCents, offer.currency)}` : ", ohne Wert";
    console.log(`Geschenk-Angebot ${offer.number} für Anfrage ${requestId} von ${customerName} angelegt${value}.`);
    console.log(`Titel: ${offer.title ?? "–"} · gültig bis ${offer.validUntil ?? "–"} · nach der Annahme keine Rechnung`);
  } else if (argFlag("decline")) {
    const reply = argValue("decline") ?? "";
    const { customerName } = declineMockRequest(requestId, reply.startsWith("--") ? "" : reply);
    console.log(`Anfrage ${requestId} von ${customerName} abgelehnt.`);
  } else {
    if (!amount || !/^\d+$/.test(amount)) {
      console.error("Betrag fehlt: ganze Zahl in Cent, z. B. 12000 für 120,00 EUR.");
      process.exit(1);
    }
    const title = titleWords.join(" ").trim();
    const { customerName, offer } = createMockOffer(requestId, Number(amount), { ...(title ? { title } : {}), ...text });
    console.log(`Angebot ${offer.number} über ${money(offer.totalCents, offer.currency)} für Anfrage ${requestId} von ${customerName} angelegt.`);
    console.log(`Titel: ${offer.title ?? "–"} · gültig bis ${offer.validUntil ?? "–"}`);
  }
  console.log(`Im Panel ansehen: ${publicBaseUrl()}/dodaci`);
} catch (err) {
  console.error(err instanceof Error ? err.message : "Das hat nicht geklappt.");
  process.exit(1);
}
