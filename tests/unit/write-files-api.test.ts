import { call } from "../helpers/route";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as download } from "@/app/api/files/[id]/download/route";
import { POST as upload } from "@/app/api/files/route";
import { FILE_MAX_BYTES } from "@/components/panel/write/rules";
import { auditRows } from "@/server/audit";
import { panelFor, type BoundPanelData } from "@/server/cc/client";
import { registerUser } from "../helpers/users";

/**
 * Dateien über die Route-Handler: Hochladen (Typ, Größe, Projekt, Art), Herunterladen als Anhang,
 * Rechtetrennung auch bei erratenen Kennungen, Herkunftsprüfung.
 */

let a: { token: string; panel: BoundPanelData };
let b: { token: string; panel: BoundPanelData };

const PROJECT_A = "a0000000-0000-4000-8000-000000000001";
const PROJECT_B = "a0000000-0000-4000-8000-000000000021";
const SEED_A = "f0000000-0000-4000-8000-000000000002"; // logo.svg
const SEED_B = "f0000000-0000-4000-8000-000000000021"; // zeitplan.pdf
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode("%PDF-1.4\n%test\n");

function form(file: File | null, fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  if (file) data.append("file", file);
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

function send(token: string | null, body: FormData, extra: Record<string, unknown> = {}) {
  return call(upload, "/api/files", { token, body, ...extra });
}

beforeAll(async () => {
  const userA = await registerUser("test", { name: "Ana Test" });
  const userB = await registerUser("zweiter", { name: "Marko Zweiter" });
  a = { token: userA.token, panel: panelFor(userA.user) };
  b = { token: userB.token, panel: panelFor(userB.user) };
});

describe("Dateien hochladen", () => {
  it("nimmt eine erlaubte Datei an – mit Projekt und Art – und zeigt sie nur diesem Kunden", async () => {
    const res = await send(a.token, form(new File([PNG], "Fotografija lokala.PNG", { type: "image/png" }), { projectId: PROJECT_A, category: "material" }));
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({
      name: "Fotografija lokala.PNG",
      sizeBytes: PNG.byteLength,
      mime: "image/png",
      uploadedBy: "customer",
      uploaderName: "Ana Test",
      projectId: PROJECT_A,
      category: "material",
    });
    const listA = (await a.panel.getFiles()).items;
    expect(listA[0]?.id).toBe(res.json.id); // neueste zuerst
    expect((await a.panel.getFiles(PROJECT_A)).items.some((f) => f.id === res.json.id)).toBe(true);
    expect((await b.panel.getFiles()).items.some((f) => f.id === res.json.id)).toBe(false);
  });

  it("ohne Projekt und ohne Art: kein Projekt, Art „material“", async () => {
    const res = await send(a.token, form(new File([PDF], "ugovor.pdf", { type: "application/pdf" })));
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ projectId: null, category: "material", mime: "application/pdf" });
    const other = await send(a.token, form(new File([PDF], "plan.pdf"), { projectId: "", category: "document" }));
    expect(other.json).toMatchObject({ projectId: null, category: "document" });
  });

  it("der Dateityp kommt aus der Endung – nicht aus der Angabe des Browsers", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const res = await send(a.token, form(new File([svg], "logo.svg", { type: "text/html" })));
    expect(res.status).toBe(201);
    expect(res.json.mime).toBe("image/svg+xml");
    const unnamed = await send(a.token, form(new File([PNG], "slika.png", { type: "" })));
    expect(unnamed.json.mime).toBe("image/png");
  });

  it("alle zwölf erlaubten Endungen kommen bis zur Prüfung des Inhalts", async () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    const webp = new TextEncoder().encode("RIFF0000WEBPVP8 ");
    const heic = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
    const samples: Array<[string, Uint8Array<ArrayBuffer>]> = [
      ["a.jpg", jpg], ["a.jpeg", jpg], ["a.png", PNG], ["a.webp", webp], ["a.heic", heic], ["a.heif", heic],
      ["a.svg", new TextEncoder().encode("<svg></svg>")], ["a.pdf", PDF], ["a.docx", zip], ["a.xlsx", zip],
      ["a.txt", new TextEncoder().encode("tekst")], ["a.zip", zip],
    ];
    for (const [name, data] of samples) {
      const res = await send(a.token, form(new File([data], name)));
      expect(res.status, name).toBe(201);
    }
  });

  it("falscher Typ: 415 – nach der Endung und nach dem Inhalt", async () => {
    for (const name of ["virus.exe", "skripta.js", "strana.html", "bez-nastavka", "slika.png.exe", ".pdf", "arhiva.tar.gz", "makro.docm"]) {
      const res = await send(a.token, form(new File([PDF], name, { type: "application/pdf" })));
      expect(res.status, name).toBe(415);
      expect(res.json).toEqual({ error: { code: "unsupported_type" } });
    }
    // Endung erlaubt, Inhalt passt nicht dazu: das meldet das Control Center
    const disguised = await send(a.token, form(new File([new TextEncoder().encode("MZ ovo nije slika")], "slika.png", { type: "image/png" })));
    expect(disguised.status).toBe(415);
    expect((await a.panel.getFiles()).items.some((f) => f.name === "virus.exe" || f.name === "slika.png.exe")).toBe(false);
  });

  it("zu groß: 413 – genau 25 MB gehen noch", async () => {
    const big = new Uint8Array(FILE_MAX_BYTES + 1);
    big.set(PDF);
    const tooLarge = await send(a.token, form(new File([big], "veliki.pdf")));
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.json).toEqual({ error: { code: "too_large" } });

    // schon die Längenangabe genügt – der Rumpf wird dann gar nicht gelesen
    const announced = await send(a.token, form(new File([PDF], "mali.pdf")), { headers: { "content-length": String(FILE_MAX_BYTES + 200_000) } });
    expect(announced.status).toBe(413);

    const exact = new Uint8Array(FILE_MAX_BYTES);
    exact.set(PDF);
    const ok = await send(a.token, form(new File([exact], "tacno-25mb.pdf")));
    expect(ok.status).toBe(201);
    expect(ok.json.sizeBytes).toBe(FILE_MAX_BYTES);
    expect((await a.panel.getFiles()).items.some((f) => f.name === "veliki.pdf")).toBe(false);
  });

  it("lehnt ab: leere Datei, keine Datei, zwei Dateien, kein Formular, unbekannte Art", async () => {
    expect((await send(a.token, form(new File([], "prazan.txt")))).json.error).toEqual({ code: "invalid", fields: { file: "empty" } });
    expect((await send(a.token, form(null))).status).toBe(400);
    expect((await send(a.token, form(null, { file: "nur ein Text" }))).status).toBe(400);
    const two = form(new File([PDF], "a.pdf"));
    two.append("file", new File([PDF], "b.pdf"));
    expect((await send(a.token, two)).status).toBe(400);
    expect((await call(upload, "/api/files", { token: a.token, json: { file: "a.pdf" } })).status).toBe(400);
    expect((await send(a.token, form(new File([PDF], "a.pdf"), { category: "geheim" }))).json.error.fields).toEqual({ category: "unknown" });
    expect((await send(a.token, form(new File([PDF], "a.pdf")), { headers: { "idempotency-key": "x" } })).status).toBe(400);
  });

  it("fremdes oder erfundenes Projekt: 400 – nichts wird gespeichert", async () => {
    const before = (await a.panel.getFiles()).items.length;
    for (const projectId of [PROJECT_B, "a0000000-0000-4000-8000-000000000099", "../..", "1 OR 1=1"]) {
      const res = await send(a.token, form(new File([PDF], "za-tudji-projekat.pdf"), { projectId }));
      expect(res.status, projectId).toBe(400);
      expect(res.json.error.fields).toEqual({ projectId: "unknown" });
    }
    expect((await a.panel.getFiles()).items.length).toBe(before);
    expect((await b.panel.getFiles()).items.some((f) => f.name === "za-tudji-projekat.pdf")).toBe(false);
  });

  it("derselbe Idempotency-Key lädt die Datei nur einmal hoch", async () => {
    const key = crypto.randomUUID();
    const once = () => send(a.token, form(new File([PDF], "jednom.pdf")), { headers: { "idempotency-key": key } });
    const first = await once();
    const second = await once();
    expect(first.status).toBe(201);
    expect(second.json.id).toBe(first.json.id);
    expect((await a.panel.getFiles()).items.filter((f) => f.name === "jednom.pdf")).toHaveLength(1);
  });

  it("Dateiname wird bereinigt: kein Pfad, keine Steuerzeichen", async () => {
    const res = await send(a.token, form(new File([PDF], "..\\..\\tajna\u0000\u0007.pdf")));
    expect(res.status).toBe(201);
    expect(res.json.name).toBe("tajna.pdf");
  });

  it("ohne Sitzung 401, von fremder Seite 403", async () => {
    expect((await send(null, form(new File([PDF], "a.pdf")))).status).toBe(401);
    const rejected = auditRows("origin_rejected").length;
    expect((await send(a.token, form(new File([PDF], "fremd.pdf")), { origin: "https://evil.example" })).status).toBe(403);
    expect((await send(a.token, form(new File([PDF], "fremd.pdf")), { origin: null })).status).toBe(403);
    expect(auditRows("origin_rejected").length).toBe(rejected + 2);
    expect((await a.panel.getFiles()).items.some((f) => f.name === "fremd.pdf")).toBe(false);
  });
});

describe("Dateien herunterladen", () => {
  const get = (token: string | null, id: string) => call(download, `/api/files/${id}/download`, { token, params: { id } });

  it("eigene Datei: als Anhang, mit festem Typ, ohne Zwischenspeichern – Inhalt unverändert", async () => {
    const content = new TextEncoder().encode("sadržaj: čćžšđ");
    const up = await send(a.token, form(new File([content], "Bilješke – čćž.txt")));
    const res = await get(a.token, up.json.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition.startsWith("attachment;")).toBe(true);
    expect(disposition).toContain("filename*=UTF-8''Bilje%C5%A1ke%20%E2%80%93%20%C4%8D%C4%87%C5%BE.txt");
    expect(disposition).toMatch(/filename="[\x20-\x7e]+"/);
    expect([...res.bytes]).toEqual([...content]);
  });

  it("SVG und PDF kommen nie zur Anzeige im Fenster des Panels", async () => {
    const res = await get(a.token, SEED_A);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="logo\.svg"/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("fremde, erratene und verformte Kennungen: 404", async () => {
    const mine = await send(a.token, form(new File([PDF], "samo-moje.pdf")));
    // B greift nach A: hochgeladene Datei, Beispieldatei; A greift nach B
    expect((await get(b.token, mine.json.id)).status).toBe(404);
    expect((await get(b.token, SEED_A)).status).toBe(404);
    expect((await get(a.token, SEED_B)).status).toBe(404);
    expect((await get(b.token, SEED_B)).status).toBe(200);
    for (const id of ["00000000-0000-4000-8000-000000000000", "f0000000-0000-4000-8000-000000000003", "..", "../../etc/passwd", "a/b", "x".repeat(81), "%2e%2e", "id?x=1", ""]) {
      const res = await get(a.token, id);
      expect(res.status, id).toBe(404);
      expect(res.json).toEqual({ error: { code: "not_found" } });
    }
    expect((await get(null, SEED_A)).status).toBe(401);
  });
});
