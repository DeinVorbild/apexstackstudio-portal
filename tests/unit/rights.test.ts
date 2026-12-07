import { beforeAll, describe, expect, it } from "vitest";
import { CcError, panelData, panelFor, type BoundPanelData } from "@/server/cc/client";
import { db } from "@/server/db";
import { registerUser } from "../helpers/users";

/**
 * Rechtetrennung: Ein Benutzer von Kunde A („Test d.o.o.“) bekommt nie Daten von Kunde B
 * („Drugi Primjer d.o.o.“) – weder über Listen noch über fremde Kennungen noch über den
 * Zwischenspeicher. Geprüft wird über die gebundene Datenschicht, also genau den Weg der Seiten.
 */

let a: BoundPanelData;
let b: BoundPanelData;
let userA: { id: string };
let userB: { id: string };

const A_MARKS = ["Test d.o.o.", "K-9001", "test-doo.example", "Web-sajt", "Mobilna aplikacija", "2026-0042", "P-2026-0012"];
const B_MARKS = ["Drugi Primjer", "K-9002", "zweiter-test.example", "2026-0038", "zeitplan.pdf"];

async function everything(panel: BoundPanelData) {
  const me = await panel.getMe();
  const visitors = await panel.getVisitors(30);
  const reports = await panel.getReports();
  return {
    me,
    overview: await panel.getOverview(),
    projects: await panel.getProjects(),
    websites: await panel.getWebsites(),
    uptime: await panel.getUptime(30),
    visitors,
    visitorDetails: await Promise.all(visitors.sites.map((s) => panel.getVisitorDetail(s.siteId))),
    visitorsToday: await panel.getVisitorsToday(),
    domains: await panel.getDomains(),
    maintenance: await panel.getMaintenance(),
    apps: await panel.getApps(),
    appUsage: await panel.getAppUsage(30),
    activity: await panel.getActivity(30),
    invoices: await panel.getInvoices(),
    offers: await panel.getOffers(),
    reports,
    reportDetails: await Promise.all(reports.months.map((m) => panel.getReport(m))),
    chat: await panel.getChat(),
    chatUpdates: await panel.getChatUpdates(),
    files: await panel.getFiles(),
    approvals: await panel.getApprovals(),
  };
}

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "ok";
  } catch (err) {
    return err instanceof CcError ? err.code : `anderer Fehler: ${String(err)}`;
  }
}

beforeAll(async () => {
  userA = (await registerUser("test", { name: "Ana Test" })).user;
  userB = (await registerUser("zweiter", { name: "Marko Zweiter" })).user;
  a = panelFor(userA);
  b = panelFor(userB);
});

describe("Rechtetrennung zwischen zwei Kunden", () => {
  it("jeder sieht seinen eigenen Kunden", async () => {
    expect((await a.getMe()).customer).toEqual({ number: "K-9001", name: "Test d.o.o.", language: "me" });
    expect((await b.getMe()).customer).toEqual({ number: "K-9002", name: "Drugi Primjer d.o.o.", language: "de" });
  });

  it("in keiner Antwort für A steht etwas von B – und umgekehrt", async () => {
    const dataA = JSON.stringify(await everything(a));
    const dataB = JSON.stringify(await everything(b));
    for (const mark of B_MARKS) expect(dataA, `A enthält „${mark}“`).not.toContain(mark);
    for (const mark of A_MARKS) expect(dataB, `B enthält „${mark}“`).not.toContain(mark);
    // Gegenprobe: die eigenen Daten sind da
    for (const mark of A_MARKS) expect(dataA).toContain(mark);
    for (const mark of B_MARKS) expect(dataB).toContain(mark);
  });

  it("alle Kennungen der beiden Kunden sind verschieden", async () => {
    const ids = async (panel: BoundPanelData) => {
      const all = await everything(panel);
      return new Set<string>([
        ...all.projects.items.map((p) => p.id),
        ...all.uptime.monitors.map((m) => m.id),
        ...all.visitors.sites.map((s) => s.siteId),
        ...all.invoices.items.map((i) => i.number),
        ...all.offers.items.map((o) => o.number),
        ...all.files.items.map((f) => f.id),
        ...all.chat.items.map((m) => m.id),
        ...all.approvals.items.map((x) => x.id),
        ...all.apps.items.map((x) => x.appId),
        ...all.domains.items.map((d) => d.name),
      ]);
    };
    const idsA = await ids(a);
    const idsB = await ids(b);
    expect(idsA.size).toBeGreaterThan(8);
    expect(idsB.size).toBeGreaterThan(4);
    for (const id of idsB) expect(idsA.has(id)).toBe(false);
  });

  it("fremde Kennungen führen ins Leere: Besucher, Rechnung, Datei, Projekt, Angebot, Freigabe, Bericht", async () => {
    const allA = await everything(a);
    const allB = await everything(b);
    const siteA = allA.visitors.sites[0]?.siteId ?? "";
    const siteB = allB.visitors.sites[0]?.siteId ?? "";
    const invoiceA = allA.invoices.items[0]?.number ?? "";
    const invoiceB = allB.invoices.items[0]?.number ?? "";
    const fileA = allA.files.items[0]?.id ?? "";
    const fileB = allB.files.items[0]?.id ?? "";
    const projectA = allA.projects.items[0]?.id ?? "";
    const projectB = allB.projects.items[0]?.id ?? "";
    const offerA = allA.offers.items[0]?.number ?? "";
    const approvalA = allA.approvals.items[0]?.id ?? "";
    const monthA = allA.reports.months[0] ?? "";
    expect([siteA, siteB, invoiceA, invoiceB, fileA, fileB, projectA, projectB, offerA, approvalA, monthA].every(Boolean)).toBe(true);

    // A greift nach B
    expect(await code(() => a.getVisitorDetail(siteB))).toBe("not_found");
    expect(await code(() => a.getInvoicePdf(invoiceB))).toBe("not_found");
    expect(await code(() => a.downloadFile(fileB))).toBe("not_found");
    expect(await code(() => a.getFiles(projectB))).toBe("not_found");
    expect(await code(() => a.uploadFile({ name: "x.txt", mime: "text/plain", data: new TextEncoder().encode("x"), projectId: projectB }))).toBe("invalid");
    expect(await code(() => a.sendChatMessage("mit fremder Datei", [fileB]))).toBe("invalid");

    // B greift nach A
    expect(await code(() => b.getVisitorDetail(siteA))).toBe("not_found");
    expect(await code(() => b.getInvoicePdf(invoiceA))).toBe("not_found");
    expect(await code(() => b.downloadFile(fileA))).toBe("not_found");
    expect(await code(() => b.getFiles(projectA))).toBe("not_found");
    expect(await code(() => b.getOfferPdf(offerA))).toBe("not_found");
    expect(await code(() => b.acceptOffer(offerA))).toBe("not_found");
    expect(await code(() => b.respondApproval(approvalA, "approve"))).toBe("not_found");
    expect(await code(() => b.getReport(monthA))).toBe("not_found");
    expect(await code(() => b.getReportPdf(monthA, "de"))).toBe("not_found");

    // der Versuch hat bei A nichts verändert
    expect((await a.getOffers()).items[0]?.status).toBe("sent");
    expect((await a.getApprovals()).items[0]?.status).toBe("pending");
    // eigene Kennungen gehen
    expect((await a.getInvoicePdf(invoiceA)).mime).toBe("application/pdf");
    expect((await b.downloadFile(fileB)).name).toBe("zeitplan.pdf");
  });

  it("Chat: fremde Zeiger zeigen nie fremde Nachrichten, und Lesemarken wirken nur beim eigenen Kunden", async () => {
    const chatA = await a.getChat();
    const chatB = await b.getChat();
    const lastA = chatA.items[0]?.id ?? "";
    // B fragt mit Zeigern aus dem Gespräch von A
    const viaBefore = await b.getChat(String(Number(lastA) + 1000));
    const viaAfter = await b.getChatUpdates("0");
    const own = new Set(chatB.items.map((m) => m.id));
    for (const m of [...viaBefore.items, ...viaAfter.items]) expect(own.has(m.id)).toBe(true);

    const unreadA = (await a.getChatUpdates()).unread;
    await b.markChatRead(lastA);
    expect((await a.getChatUpdates()).unread).toBe(unreadA);
  });

  it("was A schreibt, taucht bei B nicht auf", async () => {
    const before = await everything(b);
    await a.sendChatMessage("Nur für Test d.o.o.");
    const uploaded = await a.uploadFile({ name: "geheim-a.txt", mime: "text/plain", data: new TextEncoder().encode("nur A") });
    await a.updatePreferences({ emailNotifications: false });

    const after = await everything(b);
    expect(after.chat).toEqual(before.chat);
    expect(after.files).toEqual(before.files);
    expect(after.me.preferences).toEqual(before.me.preferences);
    expect(JSON.stringify(after)).not.toContain("geheim-a.txt");
    expect(await code(() => b.downloadFile(uploaded.id))).toBe("not_found");
    expect((await a.getFiles()).items.some((f) => f.id === uploaded.id)).toBe(true);
    expect(Buffer.from((await a.downloadFile(uploaded.id)).data).toString()).toBe("nur A");
  });

  it("der Zwischenspeicher teilt nichts zwischen Benutzern – auch nicht innerhalb eines Kunden", async () => {
    const first = await a.getProjects();
    const second = await b.getProjects();
    expect(second.items.map((p) => p.id)).not.toEqual(first.items.map((p) => p.id));

    const colleague = (await registerUser("test", { name: "Kolegica Test" })).user;
    const c = panelFor(colleague);
    expect((await a.getMe()).user.name).toBe("Ana Test");
    expect((await c.getMe()).user.name).toBe("Kolegica Test");
    expect((await a.getMe()).user.name).toBe("Ana Test");
  });

  it("ein kopierter Schlüssel-Eintrag nützt nichts: er ist an sein Konto gebunden", async () => {
    const victim = (await registerUser("test", { name: "Opfer Test" })).user;
    const thief = (await registerUser("zweiter", { name: "Dieb Zweiter" })).user;
    const stolen = db().prepare("SELECT key_ciphertext FROM users WHERE id = ?").get(victim.id) as { key_ciphertext: string };
    db().prepare("UPDATE users SET key_ciphertext = ? WHERE id = ?").run(stolen.key_ciphertext, thief.id);
    panelData().forgetUser(thief.id);
    // nicht die Daten des Opfers, sondern eine Störung
    expect(await code(() => panelFor(thief).getMe())).toBe("unavailable");
    expect(await code(() => panelFor(thief).getProjects())).toBe("unavailable");
  });

  it("ohne Konto gibt es keine Daten", async () => {
    expect(await code(() => panelFor({ id: "gibt-es-nicht" }).getMe())).toBe("unauthorized");
    expect(await code(() => panelFor({ id: "' OR 1=1 --" }).getProjects())).toBe("unauthorized");
  });
});
