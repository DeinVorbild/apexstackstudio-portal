import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  clockTime,
  compareIds,
  dayKey,
  describeDay,
  isReadByApexStack,
  linkify,
  mergeMessages,
  newestId,
  oldestId,
  settlePending,
  unreadAfter,
  unreadMessageIds,
  type ChatItem,
  type PendingItem,
} from "@/components/panel/write/chat-model";
import { decimalMark, displayUrl, fileKind, formatBytes, safeHttpUrl } from "@/components/panel/write/format";

/** Der Chat als reine Rechnung: Reihenfolge, Nachladen, doppeltes Absenden, Gelesen, Zeit, Links. */

function msg(id: string, from: ChatItem["from"] = "apexstack", extra: Partial<ChatItem> = {}): ChatItem {
  return {
    id,
    at: "2026-11-15T09:00:00.000Z",
    from,
    authorName: from === "customer" ? "Ana Test" : "Leo",
    text: `poruka ${id}`,
    attachments: [],
    ...extra,
  };
}

function pending(key: string, text: string, extra: Partial<PendingItem> = {}): PendingItem {
  return { key, createdAt: Date.parse("2026-11-15T09:00:00.000Z"), text, attachments: [], status: "sending", ...extra };
}

describe("Reihenfolge", () => {
  it("vergleicht Kennungen als Zahlen – auch jenseits dessen, was JavaScript genau rechnen kann", () => {
    expect(compareIds("9", "10")).toBeLessThan(0);
    expect(compareIds("1002", "1001")).toBeGreaterThan(0);
    expect(compareIds("007", "7")).toBe(0);
    expect(compareIds("9007199254740993", "9007199254740992")).toBeGreaterThan(0);
    expect(compareIds("99999999999999999999", "100000000000000000000")).toBeLessThan(0);
    expect(["10", "9", "100", "1"].sort(compareIds)).toEqual(["1", "9", "10", "100"]);
  });

  it("führt zusammen: älteste zuerst, jede Kennung einmal – gleich, in welcher Reihenfolge geliefert wird", () => {
    const shown = [msg("5"), msg("6"), msg("7")];
    const olderNewestFirst = [msg("4"), msg("3"), msg("2")]; // „ältere laden“ liefert neueste zuerst
    const updates = [msg("7"), msg("8"), msg("9")]; // Abholen liefert älteste zuerst, mit Überschneidung
    const merged = mergeMessages(mergeMessages(shown, olderNewestFirst), updates);
    expect(merged.map((m) => m.id)).toEqual(["2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(oldestId(merged)).toBe("2");
    expect(newestId(merged)).toBe("9");
    expect(newestId([])).toBeNull();
    expect(oldestId([])).toBeNull();
  });

  it("Nachladen verändert die schon gezeigten Nachrichten nicht und wiederholt nichts", () => {
    const first = [msg("101"), msg("102")];
    const again = mergeMessages(first, [msg("102"), msg("101"), msg("100")]);
    expect(again.map((m) => m.id)).toEqual(["100", "101", "102"]);
    expect(first.map((m) => m.id)).toEqual(["101", "102"]); // Eingabe bleibt unberührt
  });

  it("die jüngere Fassung einer Nachricht gewinnt", () => {
    const merged = mergeMessages([msg("1", "customer", { text: "alt" })], [msg("1", "customer", { text: "neu" })]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.text).toBe("neu");
  });
});

describe("Doppeltes Absenden und optimistische Nachrichten", () => {
  it("eine angekommene eigene Nachricht nimmt genau eine wartende heraus", () => {
    const waiting = [pending("k1", "ok"), pending("k2", "ok"), pending("k3", "nešto drugo")];
    const arrived = [msg("50", "customer", { text: "ok" })];
    const rest = settlePending(waiting, arrived, "Ana Test");
    expect(rest.map((p) => p.key)).toEqual(["k2", "k3"]);
    // kommt die zweite auch an, bleibt nur die dritte
    expect(settlePending(rest, [msg("51", "customer", { text: "ok" })], "Ana Test").map((p) => p.key)).toEqual(["k3"]);
  });

  it("verwechselt nichts: fremder Verfasser, ApexStack, anderer Text, andere Anhänge, alte Nachricht", () => {
    const file = { fileId: "f1", name: "a.pdf", sizeBytes: 1, mime: "application/pdf" };
    const waiting = [pending("k1", "ok", { attachments: [file] })];
    const same = { text: "ok", attachments: [file] };
    expect(settlePending(waiting, [msg("1", "customer", { ...same, authorName: "Kolega Test" })], "Ana Test")).toHaveLength(1);
    expect(settlePending(waiting, [msg("1", "apexstack", { ...same, authorName: "Ana Test" })], "Ana Test")).toHaveLength(1);
    expect(settlePending(waiting, [msg("1", "customer", { text: "ok!", attachments: [file] })], "Ana Test")).toHaveLength(1);
    expect(settlePending(waiting, [msg("1", "customer", { text: "ok", attachments: [] })], "Ana Test")).toHaveLength(1);
    expect(settlePending(waiting, [msg("1", "customer", { ...same, at: "2026-11-15T08:00:00.000Z" })], "Ana Test")).toHaveLength(1);
    expect(settlePending(waiting, [msg("1", "customer", same)], "Ana Test")).toHaveLength(0);
  });

  it("eine gescheiterte Nachricht bleibt stehen, bis sie ankommt oder verworfen wird", () => {
    const failed = [pending("k1", "nije prošlo", { status: "failed", problem: "network" })];
    expect(settlePending(failed, [msg("9")], "Ana Test")).toEqual(failed);
    expect(settlePending(failed, [msg("10", "customer", { text: "nije prošlo" })], "Ana Test")).toEqual([]);
  });
});

describe("Gelesen", () => {
  it("eigene Nachricht gilt als gelesen bis einschließlich readUpTo", () => {
    expect(isReadByApexStack(msg("1001", "customer"), "1001")).toBe(true);
    expect(isReadByApexStack(msg("1001", "customer"), "5000")).toBe(true);
    expect(isReadByApexStack(msg("5001", "customer"), "5000")).toBe(false);
    expect(isReadByApexStack(msg("1001", "customer"), null)).toBe(false);
    expect(isReadByApexStack(msg("1001", "apexstack"), "5000")).toBe(false);
  });

  it("ungelesen sind die jüngsten Nachrichten von ApexStack – so viele, wie der Server zählt", () => {
    const list = [msg("1", "apexstack"), msg("2", "customer"), msg("3", "apexstack"), msg("4", "apexstack"), msg("5", "customer")];
    expect(unreadMessageIds(list, 0)).toEqual([]);
    expect(unreadMessageIds(list, 2)).toEqual(["3", "4"]);
    expect(unreadMessageIds(list, 99)).toEqual(["1", "3", "4"]);
    expect(unreadMessageIds(list, -1)).toEqual([]);
    expect(unreadAfter(["3", "4"], null)).toBe(2);
    expect(unreadAfter(["3", "4"], "3")).toBe(1);
    expect(unreadAfter(["3", "4"], "4")).toBe(0);
    expect(unreadAfter(["3", "4"], "100")).toBe(0);
  });
});

describe("Zeit in Europe/Podgorica", () => {
  it("Uhrzeit: Winterzeit +1, Sommerzeit +2", () => {
    expect(clockTime("2026-11-15T09:12:00.000Z")).toBe("10:12");
    expect(clockTime("2026-07-15T09:12:00.000Z")).toBe("11:12");
    expect(clockTime("2026-11-15T23:05:00.000Z")).toBe("00:05");
    expect(clockTime("kein Datum")).toBe("");
  });

  it("Tag: wechselt um Mitternacht in Montenegro, nicht in UTC", () => {
    expect(dayKey("2026-11-14T22:59:59.000Z")).toBe("2026-11-14");
    expect(dayKey("2026-11-14T23:00:00.000Z")).toBe("2026-11-15");
    expect(dayKey("2026-12-31T23:30:00.000Z")).toBe("2027-01-01");
  });

  it("Tagestrenner: heute, gestern, sonst Datum – mit Jahr nur, wenn es ein anderes ist", () => {
    const now = Date.parse("2026-11-15T12:00:00.000Z");
    expect(describeDay("2026-11-15", now)).toEqual({ kind: "today" });
    expect(describeDay("2026-11-14", now)).toEqual({ kind: "yesterday" });
    expect(describeDay("2026-11-13", now)).toEqual({ kind: "date", day: 13, month: 11, year: 2026, sameYear: true });
    expect(describeDay("2025-12-31", now)).toEqual({ kind: "date", day: 31, month: 12, year: 2025, sameYear: false });
    // am 1. Januar ist „gestern“ der 31. Dezember
    expect(describeDay("2026-12-31", Date.parse("2027-01-01T10:00:00.000Z"))).toEqual({ kind: "yesterday" });
  });
});

describe("Ansicht", () => {
  const list: ChatItem[] = [
    msg("1", "customer", { at: "2026-11-13T10:05:00.000Z" }),
    msg("2", "apexstack", { at: "2026-11-14T09:12:00.000Z" }),
    msg("3", "apexstack", { at: "2026-11-14T09:13:00.000Z" }),
    msg("4", "customer", { at: "2026-11-14T23:30:00.000Z" }), // schon der 15. in Montenegro
    msg("5", "customer", { at: "2026-11-15T08:00:00.000Z" }),
  ];

  it("älteste oben, je Tag ein Trenner, Folgen desselben Verfassers gehören zusammen", () => {
    const rows = buildTimeline(list, []);
    expect(rows.map((r) => (r.kind === "day" ? `tag ${r.day}` : r.kind === "message" ? r.message.id : r.kind))).toEqual([
      "tag 2026-11-13",
      "1",
      "tag 2026-11-14",
      "2",
      "3",
      "tag 2026-11-15",
      "4",
      "5",
    ]);
    const flags = Object.fromEntries(rows.flatMap((r) => (r.kind === "message" ? [[r.message.id, `${r.first}/${r.last}`]] : [])));
    expect(flags).toEqual({ "1": "true/true", "2": "true/false", "3": "false/true", "4": "true/false", "5": "false/true" });
  });

  it("wartende eigene Nachrichten stehen ganz unten und schließen an die eigenen an", () => {
    const now = Date.parse("2026-11-15T08:01:00.000Z");
    const rows = buildTimeline(list, [pending("k1", "šalje se", { createdAt: now }), pending("k2", "i ova", { createdAt: now })]);
    const tail = rows.slice(-3);
    expect(tail.map((r) => r.kind)).toEqual(["message", "pending", "pending"]);
    expect(tail[0]).toMatchObject({ last: false });
    expect(tail[1]).toMatchObject({ first: false, last: false });
    expect(tail[2]).toMatchObject({ first: false, last: true });
    // ein neuer Tag bekommt auch für eine wartende Nachricht einen Trenner
    const tomorrow = buildTimeline(list, [pending("k3", "sutra", { createdAt: Date.parse("2026-11-16T08:00:00.000Z") })]);
    expect(tomorrow.slice(-2).map((r) => (r.kind === "day" ? r.day : r.kind))).toEqual(["2026-11-16", "pending"]);
  });

  it("Marke „neu“ steht vor der ersten ungelesenen Nachricht und trennt die Folge", () => {
    const rows = buildTimeline(list, [], { firstUnreadId: "3" });
    const kinds = rows.map((r) => (r.kind === "message" ? r.message.id : r.kind));
    expect(kinds.slice(3, 6)).toEqual(["2", "unread", "3"]);
    const two = rows.find((r) => r.kind === "message" && r.message.id === "2");
    const three = rows.find((r) => r.kind === "message" && r.message.id === "3");
    expect(two).toMatchObject({ last: true });
    expect(three).toMatchObject({ first: true });
  });

  it("leer bleibt leer", () => {
    expect(buildTimeline([], [])).toEqual([]);
  });
});

describe("Links im Text", () => {
  const links = (text: string) => linkify(text).flatMap((p) => (p.kind === "link" ? [p.href] : []));

  it("nur vollständige http(s)-Adressen werden Links", () => {
    expect(links("Pogledaj https://pregled.test-doo.example/novo?a=1&b=2 i javi.")).toEqual(["https://pregled.test-doo.example/novo?a=1&b=2"]);
    expect(links("http://test.example i https://b.example/x")).toEqual(["http://test.example/", "https://b.example/x"]);
    for (const text of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "www.test.example",
      "ftp://test.example/a",
      "mailto:ana@test.example",
      "vbscript:msgbox(1)",
      "https://",
      "https://korisnik:lozinka@test.example/",
    ]) {
      expect(links(text), text).toEqual([]);
      expect(linkify(text)).toEqual([{ kind: "text", value: text }]);
    }
  });

  it("Satzzeichen am Ende gehören zum Satz; der Text bleibt vollständig erhalten", () => {
    const text = "Vidi (https://test.example/a_(b)) ili https://test.example/c. Zatim „https://test.example/d“!";
    const parts = linkify(text);
    expect(parts.map((p) => p.value).join("")).toBe(text);
    expect(parts.flatMap((p) => (p.kind === "link" ? [p.value] : []))).toEqual([
      "https://test.example/a_(b)",
      "https://test.example/c",
      "https://test.example/d",
    ]);
  });

  it("HTML im Text bleibt Text – es entsteht nie Markup", () => {
    const text = '<img src=x onerror=alert(1)> <a href="https://evil.example">klik</a>';
    const parts = linkify(text);
    expect(parts.map((p) => p.value).join("")).toBe(text);
    // als Link gilt nur die Adresse selbst, ohne die Zeichen drumherum
    expect(parts.flatMap((p) => (p.kind === "link" ? [p.value] : []))).toEqual(["https://evil.example"]);
    expect(parts.filter((p) => p.kind === "text").some((p) => p.value.includes("<img"))).toBe(true);
  });

  it("Zeilenumbrüche und leere Texte", () => {
    expect(linkify("")).toEqual([]);
    expect(linkify("prvi\ndrugi")).toEqual([{ kind: "text", value: "prvi\ndrugi" }]);
  });
});

describe("Anzeige-Hilfen", () => {
  it("Dateigröße kurz, Dezimalzeichen je Sprache", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(340 * 1024)).toBe("340 KB");
    expect(formatBytes(2.4 * 1024 * 1024)).toBe("2,4 MB");
    expect(formatBytes(2.4 * 1024 * 1024, ".")).toBe("2.4 MB");
    expect(formatBytes(25 * 1024 * 1024)).toBe("25 MB");
    expect(formatBytes(-1)).toBe("");
    expect(decimalMark("en-GB")).toBe(".");
    expect(decimalMark("sr-Latn-ME")).toBe(",");
    expect(decimalMark("de-DE")).toBe(",");
  });

  it("Symbol nach Art der Datei", () => {
    expect(fileKind("logo.SVG")).toBe("image");
    expect(fileKind("a.pdf")).toBe("pdf");
    expect(fileKind("a.xlsx")).toBe("sheet");
    expect(fileKind("a.docx")).toBe("text");
    expect(fileKind("a.zip")).toBe("archive");
    expect(fileKind("a")).toBe("other");
  });

  it("Vorschau-Link: nur http(s), ohne Zugangsdaten", () => {
    expect(safeHttpUrl("https://pregled.test-doo.example/")).toBe("https://pregled.test-doo.example/");
    expect(displayUrl("https://pregled.test-doo.example/")).toBe("pregled.test-doo.example");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.example", "/relativ", "", null, "https://a:b@evil.example/"]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
  });
});
