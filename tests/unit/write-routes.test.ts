import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Die Route-Handler der Bereiche zum Mitmachen als Text geprüft: Jeder läuft durch den Rahmen
 * `apiRoute` (Herkunft, Sitzung, neutrale Fehler), keiner ruft selbst ins Netz, keiner baut eine
 * Adresse aus Angaben des Browsers – es gibt nur feste Aufrufe der Datenschicht.
 */

const API = path.resolve(__dirname, "../../src/app/api");
const AREAS = ["chat", "files", "invoices", "offers", "approvals", "requests", "issues"];

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

const files = AREAS.flatMap((area) => routeFiles(path.join(API, area)));
const rel = (file: string) => path.relative(API, file);

describe("Route-Handler: fester Satz, fester Rahmen", () => {
  it("genau diese Adressen gibt es", () => {
    expect(files.map(rel).sort()).toEqual(
      [
        "approvals/[id]/respond/route.ts",
        "chat/messages/route.ts",
        "chat/read/route.ts",
        "chat/unread/route.ts",
        "chat/updates/route.ts",
        "files/[id]/download/route.ts",
        "files/route.ts",
        "invoices/[number]/pdf/route.ts",
        "issues/[id]/messages/route.ts",
        "issues/[id]/reopen/route.ts",
        "issues/route.ts",
        "offers/[number]/accept/route.ts",
        "offers/[number]/pdf/route.ts",
        "requests/[id]/messages/route.ts",
        "requests/[id]/withdraw/route.ts",
        "requests/route.ts",
      ].sort(),
    );
  });

  it("jeder Handler läuft durch apiRoute mit Sitzung und wird nie zwischengespeichert", () => {
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      const handlers = [...source.matchAll(/export (?:const|function) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]);
      expect(handlers.length, rel(file)).toBeGreaterThan(0);
      expect(source.match(/apiRoute\(\{ auth: true \}/g)?.length ?? 0, rel(file)).toBe(handlers.length);
      expect(source, rel(file)).toContain('export const dynamic = "force-dynamic"');
      expect(handlers.every((h) => h === "GET" || h === "POST"), rel(file)).toBe(true);
    }
  });

  it("kein Handler ruft selbst ins Netz, liest Schlüssel oder nimmt einen Kunden vom Browser an", () => {
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, rel(file)).not.toMatch(/\bfetch\(/);
      expect(source, rel(file)).not.toMatch(/process\.env|decryptKey|key_ciphertext|cpk_|cps_/);
      expect(source, rel(file)).not.toMatch(/customer(Id|Number|Key)|userId/);
      // die Datenschicht gibt es nur gebunden an das Konto der Sitzung
      expect(source, rel(file)).toMatch(/panelWithFeature\(session|panelFor\(session\.user\)/);
      expect(source, rel(file)).not.toMatch(/panelData\(\)/);
    }
  });

  it("was aus der Adresse kommt, wird vor dem Aufruf der Datenschicht geprüft", () => {
    for (const file of files.filter((f) => /\[\w+\]/.test(f))) {
      const source = fs.readFileSync(file, "utf8");
      const check = source.search(/if \(!is(Id|DocumentNumber|RequestId|IssueId)\((id|number)\)\) return notFound\(\);/);
      const use = source.search(/panel(For\(session\.user\))?\.(downloadFile|getInvoicePdf|getOfferPdf|acceptOffer|respondApproval|withdrawRequest|reopenIssue|sendRequestMessage|sendIssueMessage)\(/);
      expect(check, rel(file)).toBeGreaterThan(-1);
      expect(use, rel(file)).toBeGreaterThan(check);
    }
  });

  it("Downloads gehen nur über die Hilfe, die immer „Anhang“ setzt", () => {
    for (const file of files.filter((f) => /download|pdf/.test(f))) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, rel(file)).toMatch(/return attachment\(/);
      expect(source, rel(file)).not.toMatch(/new Response\(/);
    }
  });
});
