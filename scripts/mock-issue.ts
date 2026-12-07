/**
 * Spielt in den Beispieldaten Leos Seite der „Prijava greške“: setzt den Stand einer Fehlermeldung
 * (in Arbeit, behoben, kein Fehler) und schreibt auf Wunsch eine kurze Antwort dazu – so, als hätte
 * Leo das im Control Center getan. Der laufende Server zeigt es beim nächsten Laden von /greske.
 * Steht die Meldung auf „resolved“ oder „rejected“, kann der Kunde sie dort mit „Još ne radi“
 * wieder öffnen.
 *
 *   npm run mock:issue                                          alle Meldungen mit Kennung und Stand zeigen
 *   npm run mock:issue -- G-9001 in_progress                    in Arbeit
 *   npm run mock:issue -- G-9001 resolved "Popravljeno."        behoben, mit Antwort
 *   npm run mock:issue -- G-9001 rejected "Ovo nije greška."    kein Fehler, mit Antwort
 */
import { isMockIssueTarget, listMockIssues, mockIssueReopenComments, setMockIssueStatus } from "../src/server/cc/mock/adapter";
import { publicBaseUrl } from "../src/server/env";
import { loadEnvFiles } from "./env";

loadEnvFiles();

const [issueId, status, ...replyWords] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));

if (!issueId) {
  const all = listMockIssues();
  if (all.length === 0) console.log("Keine Fehlermeldungen in den Beispieldaten.");
  for (const { customerName, issue } of all) {
    console.log(`${issue.id.padEnd(8)} ${issue.status.padEnd(12)} ${issue.severity.padEnd(9)} ${customerName} · ${issue.project} · ${issue.title}`);
    for (const again of mockIssueReopenComments(issue.id)) console.log(`${" ".repeat(9)}„Još ne radi“ (${again.by}): ${again.comment.replace(/\n/g, " ")}`);
  }
  console.log("");
  console.log("Stand setzen:  npm run mock:issue -- <kennung> <in_progress|resolved|rejected> [antwort]");
  process.exit(0);
}

if (!isMockIssueTarget(status)) {
  console.error("Stand fehlt oder ist unbekannt. Möglich: in_progress, resolved, rejected.");
  process.exit(1);
}

try {
  const { customerName, issue } = setMockIssueStatus(issueId, status, replyWords.join(" "));
  console.log(`Fehlermeldung ${issue.id} von ${customerName} steht jetzt auf „${issue.status}“.`);
  console.log(issue.reply ? `Antwort: ${issue.reply}` : "Ohne Antwort.");
  console.log(`Im Panel ansehen: ${publicBaseUrl()}/greske`);
} catch (err) {
  console.error(err instanceof Error ? err.message : "Das hat nicht geklappt.");
  process.exit(1);
}
