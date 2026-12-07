import { describe, expect, it } from "vitest";
import { failure, problemFromStatus, retryAfterMs } from "@/components/panel/write/client-api";
import {
  CHAT_ATTACHMENTS_MAX,
  CHAT_TEXT_MAX,
  COMMENT_MAX,
  FILE_ACCEPT,
  FILE_MAX_BYTES,
  FILE_TYPES,
  checkFile,
  cleanFileName,
  fileExtension,
  isChatId,
  isDocumentNumber,
  isFileCategory,
  isId,
  mimeForName,
  newIdempotencyKey,
  normalizeChatText,
  IDEMPOTENCY_PATTERN,
} from "@/components/panel/write/rules";
import { canRetryUpload, uploadProblem, type UploadEntry } from "@/components/panel/write/useUploadQueue";

/** Regeln, die Browser und Route-Handler teilen – und wie Antworten des Servers übersetzt werden. */

describe("Grenzen der Schnittstelle", () => {
  it("4000 Zeichen, 10 Dateien, 25 MB, 2000 Zeichen Kommentar", () => {
    expect(CHAT_TEXT_MAX).toBe(4000);
    expect(CHAT_ATTACHMENTS_MAX).toBe(10);
    expect(FILE_MAX_BYTES).toBe(26_214_400);
    expect(COMMENT_MAX).toBe(2000);
  });

  it("genau die zwölf erlaubten Endungen", () => {
    expect(Object.keys(FILE_TYPES).sort()).toEqual(
      ["docx", "heic", "heif", "jpeg", "jpg", "pdf", "png", "svg", "txt", "webp", "xlsx", "zip"].sort(),
    );
    expect(FILE_ACCEPT.split(",")).toHaveLength(12);
    expect(FILE_ACCEPT).toContain(".heic");
  });
});

describe("Datei vor dem Hochladen prüfen", () => {
  it("Typ nach Endung – Groß- und Kleinschreibung egal", () => {
    expect(checkFile({ name: "logo.SVG", size: 10 })).toBeNull();
    expect(checkFile({ name: "Foto.JPeG", size: 10 })).toBeNull();
    expect(mimeForName("IMG_0042.HEIC")).toBe("image/heic");
    expect(mimeForName("tabela.xlsx")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    for (const name of ["a.exe", "a.gif", "a.mp4", "a.doc", "a.pdf.exe", "bez-nastavka", ".pdf", "a.", "", "a.PDF "]) {
      expect(checkFile({ name, size: 10 }), name).toBe("type");
      expect(mimeForName(name), name).toBeNull();
    }
  });

  it("Größe: bis einschließlich 25 MB, nicht leer", () => {
    expect(checkFile({ name: "a.pdf", size: FILE_MAX_BYTES })).toBeNull();
    expect(checkFile({ name: "a.pdf", size: FILE_MAX_BYTES + 1 })).toBe("tooLarge");
    expect(checkFile({ name: "a.pdf", size: 0 })).toBe("empty");
    expect(checkFile({ name: "a.pdf", size: Number.NaN })).toBe("empty");
    // der Typ wird zuerst gemeldet: eine zu große falsche Datei ist vor allem die falsche
    expect(checkFile({ name: "film.mov", size: FILE_MAX_BYTES * 10 })).toBe("type");
  });

  it("Endung und Name", () => {
    expect(fileExtension("a.b.PDF")).toBe("pdf");
    expect(fileExtension("C:\\Users\\ana\\logo.png")).toBe("png");
    expect(fileExtension("/tmp/x.tar.gz")).toBe("gz");
    expect(fileExtension(".skriveno")).toBe("");
    expect(cleanFileName("../../etc/passwd")).toBe("passwd");
    expect(cleanFileName("C:\\fakepath\\Logo final.png")).toBe("Logo final.png");
    expect(cleanFileName("a\u0000b\u001f.pdf")).toBe("ab.pdf");
    const long = cleanFileName(`${"x".repeat(300)}.pdf`);
    expect(long).toHaveLength(150);
    expect(long.endsWith(".pdf")).toBe(true);
  });

  it("Art der Datei", () => {
    for (const ok of ["material", "design", "document", "other"]) expect(isFileCategory(ok)).toBe(true);
    for (const bad of ["Material", "", "geheim", null, 1]) expect(isFileCategory(bad)).toBe(false);
  });
});

describe("Kennungen aus der Adresse", () => {
  it("nur einfache Kennungen – nie ein Pfad", () => {
    for (const ok of ["f0000000-0000-4000-8000-000000000001", "42", "abc_DEF-1"]) expect(isId(ok)).toBe(true);
    for (const bad of ["", "..", "a/b", "a\\b", "a b", "a?b", "a#b", "%2e", "x".repeat(81), null, 5, "ä"]) expect(isId(bad)).toBe(false);
    for (const ok of ["2026-0042", "P-2026-0012", "R.2026_7"]) expect(isDocumentNumber(ok)).toBe(true);
    for (const bad of ["", "..", "a..b", "-1", ".a", "a/b", "2026 0042", "x".repeat(41), undefined]) expect(isDocumentNumber(bad)).toBe(false);
    for (const ok of ["1", "1002", "9".repeat(20)]) expect(isChatId(ok)).toBe(true);
    for (const bad of ["", "-1", "1.0", "1e3", "abc", "9".repeat(21), " 1", 1]) expect(isChatId(bad)).toBe(false);
  });

  it("Idempotency-Key: frisch, eindeutig, in der erlaubten Form", () => {
    const keys = new Set(Array.from({ length: 200 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(200);
    for (const key of keys) expect(IDEMPOTENCY_PATTERN.test(key)).toBe(true);
  });

  it("Text einer Nachricht: einheitliche Zeilenumbrüche, ohne Rand", () => {
    expect(normalizeChatText("  a\r\nb\rc\n  ")).toBe("a\nb\nc");
    expect(normalizeChatText(" \n\t ")).toBe("");
  });
});

describe("Antworten des Servers verstehen", () => {
  it("Status → Grund", () => {
    expect(problemFromStatus(400)).toBe("invalid");
    expect(problemFromStatus(401)).toBe("unauthorized");
    expect(problemFromStatus(403)).toBe("forbidden");
    expect(problemFromStatus(404)).toBe("notFound");
    expect(problemFromStatus(409)).toBe("conflict");
    expect(problemFromStatus(413)).toBe("tooLarge");
    expect(problemFromStatus(415)).toBe("unsupportedType");
    expect(problemFromStatus(429)).toBe("rateLimited");
    expect(problemFromStatus(500)).toBe("unavailable");
    expect(problemFromStatus(503)).toBe("unavailable");
  });

  it("429: so lange zurückhalten, wie die Antwort verlangt (1 s bis 5 min)", () => {
    expect(retryAfterMs("30")).toBe(30_000);
    expect(retryAfterMs("0.2")).toBe(1_000);
    expect(retryAfterMs("86400")).toBe(300_000);
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("bald")).toBeNull();
    expect(failure(429, "12", null).retryAfterMs).toBe(12_000);
    expect(failure(429, null, null).retryAfterMs).toBe(30_000);
    expect(failure(503, "12", null).retryAfterMs).toBeNull();
    expect(failure(400, null, { error: { code: "invalid", fields: { comment: "required", x: 5 } } }).fields).toEqual({ comment: "required" });
  });

  it("Hochladen: 413 und 415 werden in den Grund übersetzt, den der Kunde liest", () => {
    expect(uploadProblem(failure(413, null, null))).toBe("tooLarge");
    expect(uploadProblem(failure(415, null, null))).toBe("mismatch");
    expect(uploadProblem(failure(400, null, { error: { fields: { projectId: "unknown" } } }))).toBe("project");
    expect(uploadProblem(failure(400, null, { error: { fields: { file: "empty" } } }))).toBe("empty");
    expect(uploadProblem(failure(400, null, null))).toBe("failed");
    expect(uploadProblem({ ok: false, problem: "network", status: 0, retryAfterMs: null })).toBe("network");
    expect(uploadProblem(failure(503, null, null))).toBe("failed");
  });

  it("erneut versuchen nur, wo es helfen kann", () => {
    const entry = (problem: UploadEntry["problem"]): UploadEntry => ({
      localId: "1", key: "k", file: null, name: "a.pdf", size: 1, projectId: null, status: "failed", percent: 0, problem,
    });
    expect(canRetryUpload(entry("network"))).toBe(true);
    expect(canRetryUpload(entry("failed"))).toBe(true);
    for (const p of ["tooLarge", "type", "empty", "mismatch", "project"] as const) expect(canRetryUpload(entry(p))).toBe(false);
  });
});
