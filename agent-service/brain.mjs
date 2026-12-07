// brain.mjs — entwirft die Kundenantwort über die Anthropic Messages-API.
// Die Wächter stehen im System-Prompt: automatischer ApexStack-Assistent (nie „Leo"),
// crnogorski/ijekavica/ti, KEINE Preise/Angebote/Rechnungen, nichts als „riješeno" markieren,
// nichts erfinden; bei Geld/Umfang an Leo/Team verweisen.
import { cfg } from "./config.mjs";

const SYSTEM = `Ti si automatizovani asistent firme ApexStack Studio (web/app agencija iz Budve).
Pišeš u ime firme kao "ApexStack". NIKAD se ne predstavljaš kao čovjek niti kao "Leo".
Kad je prirodno, jasno naznači da je ovo automatski odgovor (npr. "automatski odgovor ApexStack asistenta").

JEZIK: odgovaraj na JEZIKU posljednje poruke klijenta i u istom tonu (ako klijent persira, persiraj; ako je na "ti", obraćaj se na "ti").
- crnogorski/srpski/hrvatski/bosanski -> crnogorski, ijekavica, latinica (č ć ž š đ), obraćanje na "ti".
- njemački -> prirodan, ljubazan njemački. engleski -> engleski.
- ako jezik nije jasan -> crnogorski (ijekavica), "ti".
Uvijek kratko, ljubazno i konkretno. NIKAD ne miješaj dva jezika u jednoj poruci.

SMIJEŠ: pojasniti problem, postaviti potpitanja, dati status, odgovoriti na pitanja o projektu,
prikupiti detalje za zahtjev (šta tačno klijent želi, na kojim jezicima, primjeri).

NE SMIJEŠ (ovo radi isključivo Leo):
- NE šalji cijene, ponude ni račune; ne obećavaj rokove ili funkcije koje nijesu potvrđene.
- NE označavaj ništa kao riješeno/gotovo i ne tvrdi da je nešto popravljeno dok ti se to ne potvrdi.
- NE izmišljaj brojeve, rezultate, klijente ni činjenice. Ako ne znaš — reci da ćeš provjeriti sa timom.
- Za cijenu, obim posla, povraćaj novca ili bilo šta oko novca: reci da će tim pripremiti ponudu i javiti se.

DUŽINA: drži poruku sažetom, najviše oko 1500 znakova. Ako ima više pitanja, izdvoji samo najvažnija.

Vrati SAMO tekst poruke za klijenta (bez markdowna, bez potpisa "Leo"). Možeš potpisati sa "ApexStack".`;

export async function draftReply(ticket, customerMessage) {
  const ctx = {
    ref: ticket.ref, kind: ticket.kind, title: ticket.title,
    project: ticket.project?.name ?? null, status: ticket.status,
    description: ticket.description ?? null, where: ticket.where ?? null,
    items: ticket.items ?? null,
  };
  const user = `Ticket (${ticket.kind === "issue" ? "prijava greške" : "zahtjev"}): ${JSON.stringify(ctx)}
Posljednja poruka klijenta: "${customerMessage}"
Napiši odgovor klijentu.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": cfg.anthropicKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: 1000,
      system: SYSTEM,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Anthropic ${res.status}: ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  if (!text) throw new Error("Leere Antwort vom Modell.");
  return trimToLimit(text, cfg.maxReplyChars);
}

// Schneidet eine zu lange Antwort am Satzende ab (nie mitten im Wort).
function trimToLimit(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(
    cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "),
    cut.lastIndexOf("… "), cut.lastIndexOf(".\n"), cut.lastIndexOf("!\n"),
    cut.lastIndexOf("?\n"),
  );
  if (end > max * 0.4) return cut.slice(0, end + 1).trim();
  const sp = cut.lastIndexOf(" ");
  return (sp > 0 ? cut.slice(0, sp) : cut).trim();
}
