import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mockCases, publicBaseUrl } from "../../env";
import { buildPasswordResetMail, writeToOutbox } from "../../mail-file";
import { isLang } from "@/lib/langs";
import { CcError } from "../errors";
import type { Ctx, PanelData } from "../panel-data";
import type {
  MailFolders,
  MailList,
  MailListQuery,
  MailMessage,
  MailSendInput,
  MailSent,
  PortalMailboxes,
  BinaryFile,
  ChatMessage,
  InvitationInfo,
  InvitationRedeemed,
  IssueInput,
  IssueStatus,
  Lang,
  PortalActivity,
  PortalApproval,
  PortalApprovals,
  PortalAppUsage,
  PortalApps,
  PortalChat,
  PortalChatUpdates,
  PortalDomains,
  PortalFile,
  PortalFiles,
  PortalInvoice,
  PortalInvoices,
  PortalIssue,
  PortalIssues,
  PortalMaintenance,
  PortalMe,
  PortalOffer,
  PortalOffers,
  PortalOverview,
  PortalPreferences,
  PortalProjects,
  PortalReport,
  PortalReports,
  PortalRequest,
  PortalRequests,
  PortalUptime,
  PortalVisitorDetail,
  PortalVisitors,
  PortalVisitorsToday,
  PortalWebsites,
  RequestInput,
  RequestStatus,
  RequestWork,
  TicketMessage,
  UploadInput,
} from "../types";
import { MockMail } from "./mail";
import { samplePdf, sampleSvg } from "./pdf";
import { sampleReport } from "./report";
import {
  MOCK_CUSTOMERS,
  type MockCustomer,
  type MockCustomerKey,
  type MockIssue,
  type MockRequest,
  type MockSeedFile,
  type MockSeedTicketMessage,
  type MockSite,
  type Rel,
} from "./sample";
import {
  loadMockState,
  mutateMockState,
  readMockFile,
  writeMockFile,
  type MockMadeOffer,
  type MockPortalUser,
  type MockState,
  type MockStoredIssue,
  type MockStoredRequest,
  type MockTicketMessage,
} from "./store";
import { DAY_MS, at, dailyValue, dayNumber, dayString, iso, previousMonth, split } from "./time";

/**
 * Adapter „mock“: dieselben Funktionen wie der Adapter „portalV1“, aber mit Beispieldaten und
 * ohne jede Verbindung nach außen. Er verhält sich wie das Control Center: Der Kunde ergibt sich
 * ALLEIN aus dem Kundenschlüssel. Jede Funktion sucht zuerst den Panel-Benutzer zu diesem
 * Schlüssel (gespeichert ist nur dessen Hash) und liefert danach ausschließlich Daten seines
 * Kunden. Unbekannter oder gesperrter Schlüssel → `unauthorized` (401).
 *
 * Anders als das echte Control Center heute hat der Mock ALLE Bereiche (auch Chat, Dateien,
 * Angebote, Freigaben, App-Nutzung, Aktivität, Anfragen „Dodaci“, Fehlermeldungen „Prijava
 * greške“) – beim ersten Beispielkunden stehen die `features` dafür auf true.
 *
 * Schaltbare Fälle über APEX_CC_MOCK_CASE (durch Komma getrennt):
 *   unauthorized (401) · rate_limited (429) · error (500) · timeout · empty · visitors_null ·
 *   eu_excluded · site_down · invite_error · mail_failed (502) · auto_invoice (Rechnung schon bei
 *   der Annahme eines Angebots, ohne Leos Bestätigung)
 */

const INVITATION_TTL_MS = 14 * DAY_MS;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_INVITATION_FAILURES = 5;
const CHAT_ID = /^\d{1,20}$/;
const MAX_ATTACHMENTS = 10;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const RESET_MAILS_PER_HOUR = 3;
const IDEMPOTENCY_TTL_MS = 24 * 3_600_000;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;
const WARN_DAYS = 14; // wie im Control Center: Domain/SSL läuft in ≤ 14 Tagen ab
// Anfragen „Dodaci“ (Vorgabe Abschnitt 14)
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;
const REQUEST_CODE = /^[a-z0-9-]{2,40}$/;
const MAX_REQUEST_ITEMS = 8;
const MAX_REQUEST_TITLE = 120;
const MAX_REQUEST_NOTE = 2000;
const INVOICE_DUE_DAYS = 14;
const OFFER_VALID_DAYS = 14;
// Fehlermeldungen „Prijava greške“ (Vorgabe Abschnitt 15)
const ISSUE_SEVERITIES = ["blocking", "annoying", "minor"] as const;
const ISSUE_TITLE = { min: 3, max: 120 };
const ISSUE_DESCRIPTION = { min: 10, max: 4000 };
const MAX_ISSUE_WHERE = 300;
const ISSUE_COMMENT = { min: 5, max: 1000 };
// Gespräch zum Ticket (Fassung 12)
const TICKET_MESSAGE = { min: 1, max: 2000 };

const ALLOWED_TYPES: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/heic": ["heic"],
  "image/heif": ["heif"],
  "image/svg+xml": ["svg"],
  "application/pdf": ["pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "text/plain": ["txt"],
  "application/zip": ["zip"],
};

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Beispiel-Kundenschlüssel: gleiche Form wie der echte („cpk_…“), damit die Geheimnis-Prüfung greift. */
function newMockKey(): string {
  return `cpk_mock_${randomBytes(24).toString("base64url")}`;
}

function clampDays(days: number, min: number, max: number): number {
  if (!Number.isFinite(days)) throw new CcError("invalid", { fields: { days: "range" } });
  return Math.min(max, Math.max(min, Math.trunc(days)));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/**
 * Gespräch zu einem Ticket: feste Beispielnachrichten (Rel-Zeit) + die im Mock gespeicherten,
 * älteste zuerst. Verhält sich wie der echte Verlauf eines Tickets.
 */
function thread(
  seed: MockSeedTicketMessage[] | undefined,
  stored: MockTicketMessage[] | undefined,
  todayNo: number,
): TicketMessage[] {
  const out: TicketMessage[] = [];
  for (const m of seed ?? []) {
    out.push({ id: m.id, at: iso(rel(todayNo, m.at)), from: m.from, authorName: m.authorName, text: m.text });
  }
  for (const m of stored ?? []) {
    out.push({ id: m.id, at: m.at, from: m.from, authorName: m.authorName, text: m.text });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

function rel(todayNo: number, r: Rel): number {
  return at(todayNo, r[0], r[1], r[2] ?? 0);
}

/** Beginnt der Inhalt so, wie der Dateityp es verlangt? (Im echten Betrieb prüft das Control Center.) */
function contentMatches(mime: string, data: Uint8Array): boolean {
  const head = Buffer.from(data.subarray(0, 16));
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  switch (mime) {
    case "application/pdf":
      return head.subarray(0, 5).toString("latin1") === "%PDF-";
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/webp":
      return head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP";
    case "image/heic":
    case "image/heif":
      return head.subarray(4, 8).toString("latin1") === "ftyp";
    case "application/zip":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return starts(0x50, 0x4b);
    case "image/svg+xml": {
      const text = Buffer.from(data.subarray(0, 512)).toString("utf8").toLowerCase();
      return text.includes("<svg");
    }
    case "text/plain":
      return !data.subarray(0, 2048).includes(0);
    default:
      return false;
  }
}

function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 150);
  return cleaned;
}

interface Scope {
  def: MockCustomer;
  user: MockPortalUser;
  state: MockState;
  now: number;
  todayNo: number;
  cases: Set<string>;
  empty: boolean;
}

export class MockAdapter implements PanelData {
  // ---- Zugang -------------------------------------------------------------------------------

  /** Findet Benutzer und Kunde zum Schlüssel. Alles Weitere arbeitet nur mit dem hier gefundenen Kunden. */
  private scope(ctx: Ctx): Scope {
    const cases = mockCases();
    if (cases.has("timeout")) throw new CcError("timeout");
    if (cases.has("rate_limited")) throw new CcError("rate_limited", { status: 429, retryAfterSeconds: 30 });
    if (cases.has("error")) throw new CcError("unavailable", { status: 500 });
    if (cases.has("unauthorized")) throw new CcError("unauthorized", { status: 401 });

    const state = loadMockState();
    const keyHash = hashToken(ctx.key.reveal());
    const user = state.portalUsers.find((u) => u.keyHash === keyHash);
    if (!user || user.status !== "active") throw new CcError("unauthorized", { status: 401 });
    const def = MOCK_CUSTOMERS[user.customerKey];
    const now = Date.now();
    return { def, user, state, now, todayNo: dayNumber(now), cases, empty: cases.has("empty") };
  }

  // ---- E-pošta (Schnittstelle 3d) ------------------------------------------------------------

  /** Postfächer gibt es nur, wenn der Bereich für diesen Kunden an ist – sonst wie im Control Center: keine. */
  private mail(ctx: Ctx): MockMail {
    const s = this.scope(ctx);
    return new MockMail(s.def.features.mail === true && !s.empty ? s.def.key : "zweiter", s.cases.has("mail_down"));
  }

  async getMailboxes(ctx: Ctx): Promise<PortalMailboxes> {
    return this.mail(ctx).mailboxes();
  }

  async getMailFolders(ctx: Ctx, mailboxId: string): Promise<MailFolders> {
    return this.mail(ctx).folders(mailboxId);
  }

  async getMailMessages(ctx: Ctx, mailboxId: string, query: MailListQuery): Promise<MailList> {
    return this.mail(ctx).list(mailboxId, query);
  }

  async getMailMessage(ctx: Ctx, mailboxId: string, folder: string, uid: number, remoteImages: boolean): Promise<MailMessage> {
    return this.mail(ctx).message(mailboxId, folder, uid, remoteImages);
  }

  async downloadMailAttachment(ctx: Ctx, mailboxId: string, folder: string, uid: number, attachmentId: string): Promise<BinaryFile> {
    return this.mail(ctx).attachment(mailboxId, folder, uid, attachmentId);
  }

  async setMailFlags(ctx: Ctx, mailboxId: string, folder: string, uids: number[], flags: { seen?: boolean; flagged?: boolean }): Promise<void> {
    this.mail(ctx).flags(mailboxId, folder, uids, flags);
  }

  async moveMail(ctx: Ctx, mailboxId: string, folder: string, uids: number[], to: string): Promise<void> {
    this.mail(ctx).move(mailboxId, folder, uids, to);
  }

  async sendMail(ctx: Ctx, mailboxId: string, input: MailSendInput): Promise<MailSent> {
    if (input.to.length === 0) throw new CcError("invalid", { status: 400, fields: { to: "required" } });
    return this.mail(ctx).send(mailboxId, input);
  }

  // ---- Registrierung ------------------------------------------------------------------------

  async lookupInvitation(token: string): Promise<InvitationInfo> {
    if (mockCases().has("invite_error")) throw new CcError("unavailable", { status: 500 });
    if (!TOKEN_PATTERN.test(token)) throw new CcError("not_found", { status: 404 });
    const state = loadMockState();
    const inv = state.invitations.find((i) => i.tokenHash === hashToken(token));
    // unbekannt, abgelaufen, eingelöst, zurückgezogen, gesperrt: bewusst nicht unterscheidbar
    if (!inv || !this.invitationOpen(inv)) throw new CcError("not_found", { status: 404 });
    const def = MOCK_CUSTOMERS[inv.customerKey];
    return {
      customer: { name: def.customer.name, language: def.customer.language },
      email: inv.email,
      name: inv.name,
      allowEmailChange: false,
      expiresAt: inv.expiresAt,
    };
  }

  private invitationOpen(inv: MockState["invitations"][number]): boolean {
    return (
      !inv.revoked &&
      !inv.redeemedAt &&
      inv.failures < MAX_INVITATION_FAILURES &&
      Date.parse(inv.expiresAt) > Date.now()
    );
  }

  async redeemInvitation(token: string, email: string, name: string): Promise<InvitationRedeemed> {
    if (mockCases().has("invite_error")) throw new CcError("unavailable", { status: 500 });
    if (!TOKEN_PATTERN.test(token)) throw new CcError("not_found", { status: 404 });
    const cleanName = name.trim();
    if (cleanName.length < 1 || cleanName.length > 120) {
      throw new CcError("invalid", { status: 400, fields: { name: "length" } });
    }
    const outcome = mutateMockState((state): InvitationRedeemed | "not_found" | "wrong_email" => {
      const inv = state.invitations.find((i) => i.tokenHash === hashToken(token));
      if (!inv || !this.invitationOpen(inv)) return "not_found";
      if (inv.email.toLowerCase() !== email.trim().toLowerCase()) {
        // falsche Adresse zählt als Fehlversuch; nach 5 ist das Token tot
        inv.failures += 1;
        return "wrong_email";
      }
      const def = MOCK_CUSTOMERS[inv.customerKey];
      const key = newMockKey();
      const user: MockPortalUser = {
        id: randomUUID(),
        customerKey: inv.customerKey,
        keyHash: hashToken(key),
        name: cleanName,
        email: inv.email.toLowerCase(),
        status: "active",
        language: def.customer.language,
        emailNotifications: true,
        createdAt: iso(Date.now()),
      };
      state.portalUsers.push(user);
      inv.redeemedAt = iso(Date.now());
      return { userId: user.id, key, customer: { ...def.customer } };
    });
    if (outcome === "not_found") throw new CcError("not_found", { status: 404 });
    if (outcome === "wrong_email") throw new CcError("invalid", { status: 400, fields: { email: "mismatch" } });
    return outcome;
  }

  /**
   * Passwort-Mail, wie sie das Control Center verschickt – im Mock landet sie im Postausgang
   * (.data/outbox). Regeln wie dort: nur aktive Benutzer (404), der Link muss ins Panel zeigen
   * (400), höchstens 3 je Benutzer und Stunde (429).
   */
  async sendPasswordResetMail(ccUserId: string, link: string): Promise<void> {
    if (mockCases().has("mail_failed")) throw new CcError("mail_failed", { status: 502 });
    if (!link.startsWith(`${publicBaseUrl()}/`)) throw new CcError("invalid", { status: 400, fields: { link: "origin" } });
    const user = mutateMockState((state): MockPortalUser | "not_found" | "rate_limited" => {
      const found = state.portalUsers.find((u) => u.id === ccUserId);
      if (!found || found.status !== "active") return "not_found";
      const since = Date.now() - 3_600_000;
      const recent = (state.resetMails[ccUserId] ?? []).filter((at) => Date.parse(at) > since);
      if (recent.length >= RESET_MAILS_PER_HOUR) return "rate_limited";
      state.resetMails[ccUserId] = [...recent, iso(Date.now())];
      return found;
    });
    if (user === "not_found") throw new CcError("not_found", { status: 404 });
    if (user === "rate_limited") throw new CcError("rate_limited", { status: 429, retryAfterSeconds: 3600 });
    const mail = buildPasswordResetMail({ lang: user.language, name: user.name, link, minutes: 60 });
    await writeToOutbox({ to: user.email, ...mail });
  }

  // ---- Lesen --------------------------------------------------------------------------------

  async getMe(ctx: Ctx): Promise<PortalMe> {
    const s = this.scope(ctx);
    return {
      customer: { ...s.def.customer },
      user: { id: s.user.id, name: s.user.name, email: s.user.email },
      projects: s.empty ? [] : s.def.projects.map((p) => ({ id: p.id, name: p.name, type: p.type, domain: p.domain })),
      // wie im Control Center („nach vorhandenen Daten“): Sobald es ein Angebot gibt, ist der Bereich an –
      // sonst könnte ein Kunde das Angebot zu seiner Anfrage nicht annehmen.
      features: { ...s.def.features, offers: s.def.features.offers || this.offers(s).length > 0 },
      preferences: { emailNotifications: s.user.emailNotifications, language: s.user.language },
      key: { name: "Kundenpanel", expiresAt: null },
    };
  }

  async getProjects(ctx: Ctx): Promise<PortalProjects> {
    const s = this.scope(ctx);
    if (s.empty) return { items: [] };
    return {
      items: s.def.projects.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        domain: p.domain,
        customerName: p.customerName ?? null,
        liveUrl: p.liveUrl,
        stage: p.stage,
        progressPercent: p.progressPercent,
        nextStep: p.nextStep
          ? {
              text: p.nextStep.text,
              waitingFor: p.nextStep.waitingFor,
              dueDate: p.nextStep.dueInDays === null ? null : dayString(s.todayNo + p.nextStep.dueInDays),
            }
          : null,
        updatedAt: iso(rel(s.todayNo, p.updated)),
      })),
    };
  }

  private sites(s: Scope): MockSite[] {
    return s.empty ? [] : s.def.sites;
  }

  private hasAnalytics(s: Scope, site: MockSite): site is MockSite & { analytics: NonNullable<MockSite["analytics"]> } {
    return site.analytics !== null && s.def.features.visitors && !s.cases.has("visitors_null");
  }

  private visitsOn(s: Scope, site: MockSite, dayNo: number): { visits: number; pageViews: number } {
    const a = site.analytics;
    if (!a) return { visits: 0, pageViews: 0 };
    const visits = dailyValue(a.seed, dayNo, a.visitsPerDay, s.now);
    return { visits, pageViews: Math.round(visits * a.pagesPerVisit) };
  }

  private visitsRange(s: Scope, site: MockSite, fromNo: number, toNo: number): { visits: number; pageViews: number } {
    let visits = 0;
    let pageViews = 0;
    for (let d = fromNo; d <= toNo; d++) {
      const v = this.visitsOn(s, site, d);
      visits += v.visits;
      pageViews += v.pageViews;
    }
    return { visits, pageViews };
  }

  /** Ausfallminuten eines Monitors an einem Tag (Beispiel: genau ein kurzer Ausfall). */
  private outageMinutes(s: Scope, site: MockSite, dayNo: number): number {
    if (!site.outage) return 0;
    const start = rel(s.todayNo, site.outage.start);
    return dayNumber(start) === dayNo ? site.outage.minutes : 0;
  }

  private uptimeDaily(s: Scope, site: MockSite, days: number): Array<{ day: string; uptimePercent: number | null }> {
    const out: Array<{ day: string; uptimePercent: number | null }> = [];
    for (let d = s.todayNo - days + 1; d <= s.todayNo; d++) {
      const down = this.outageMinutes(s, site, d);
      out.push({ day: dayString(d), uptimePercent: round3(((1440 - down) / 1440) * 100) });
    }
    return out;
  }

  private uptimePercent(s: Scope, site: MockSite, days: number): number {
    const daily = this.uptimeDaily(s, site, days);
    return round3(sum(daily.map((d) => d.uptimePercent ?? 100)) / daily.length);
  }

  private downSince(s: Scope, index: number): string | null {
    return s.cases.has("site_down") && index === 0 ? iso(s.now - 12 * 60_000) : null;
  }

  async getWebsites(ctx: Ctx): Promise<PortalWebsites> {
    const s = this.scope(ctx);
    return {
      items: this.sites(s).map((site, i) => {
        const since = this.downSince(s, i);
        return {
          projectId: site.projectId,
          name: site.name,
          domain: site.domain,
          url: site.url,
          status: since ? ("down" as const) : ("up" as const),
          downSince: since,
          uptime30dPercent: this.uptimePercent(s, site, 30),
          avgLatencyMs: site.latencyMs,
          visits7d: this.hasAnalytics(s, site) ? this.visitsRange(s, site, s.todayNo - 6, s.todayNo).visits : null,
          speed: site.speed
            ? { performance: site.speed.performance, seo: site.speed.seo, measuredAt: iso(rel(s.todayNo, site.speed.measured)) }
            : null,
        };
      }),
    };
  }

  async getUptime(ctx: Ctx, days: number): Promise<PortalUptime> {
    const s = this.scope(ctx);
    const n = clampDays(days, 7, 90);
    const sites = this.sites(s);
    const system = s.empty ? [] : (s.def.systemMonitors ?? []);
    const incidents: PortalUptime["incidents"] = [];
    [...sites, ...system].forEach((site, i) => {
      if (site.outage) {
        const start = rel(s.todayNo, site.outage.start);
        if (dayNumber(start) > s.todayNo - n) {
          incidents.push({
            monitor: site.domain,
            startedAt: iso(start),
            endedAt: iso(start + site.outage.minutes * 60_000),
            minutes: site.outage.minutes,
          });
        }
      }
      const since =
        i < sites.length
          ? this.downSince(s, i)
          : s.cases.has("system_down") && i === sites.length
            ? iso(s.now - 23 * 60_000)
            : null;
      if (since) incidents.push({ monitor: site.domain, startedAt: since, endedAt: null, minutes: null });
    });
    incidents.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const monitor = (site: MockSite, kind: "website" | "system") => ({
      id: site.monitorId,
      name: site.domain,
      url: site.url,
      uptimePercent: this.uptimePercent(s, site, n),
      avgLatencyMs: site.latencyMs,
      daily: this.uptimeDaily(s, site, n),
      // ⏳ diese beiden Felder liefert das Control Center noch nicht – ohne sie leitet das Panel ab
      ...(s.cases.has("no_monitor_kind") ? {} : { projectId: site.projectId, kind }),
    });
    return {
      days: n,
      monitors: [...sites.map((site) => monitor(site, "website")), ...system.map((site) => monitor(site, "system"))],
      incidents,
    };
  }

  async getVisitors(ctx: Ctx, days: number): Promise<PortalVisitors> {
    const s = this.scope(ctx);
    const n = clampDays(days, 7, 180);
    const euExcluded = s.cases.has("eu_excluded");
    return {
      days: n,
      sites: this.sites(s)
        .filter((site) => this.hasAnalytics(s, site))
        .map((site) => {
          const from = s.todayNo - n + 1;
          const daily = [];
          for (let d = from; d <= s.todayNo; d++) daily.push({ day: dayString(d), ...this.visitsOn(s, site, d) });
          const prev = this.visitsRange(s, site, from - n, from - 1);
          return {
            siteId: site.analytics?.siteId ?? "",
            host: site.domain,
            projectId: site.projectId,
            euExcluded,
            totals: {
              visits: sum(daily.map((d) => d.visits)),
              pageViews: sum(daily.map((d) => d.pageViews)),
              visitsPrev: prev.visits,
              pageViewsPrev: prev.pageViews,
            },
            daily,
          };
        }),
    };
  }

  async getVisitorDetail(ctx: Ctx, siteId: string): Promise<PortalVisitorDetail> {
    const s = this.scope(ctx);
    // Nur unter den Websites DIESES Kunden suchen – eine fremde Kennung gibt es hier schlicht nicht.
    const site = this.sites(s).find((x) => this.hasAnalytics(s, x) && x.analytics?.siteId === siteId);
    if (!site) throw new CcError("not_found");
    const from = s.todayNo - 6;
    const total = this.visitsRange(s, site, from, s.todayNo);
    return {
      siteId,
      host: site.domain,
      euExcluded: s.cases.has("eu_excluded"),
      period: { from: dayString(from), to: dayString(s.todayNo) },
      visits: total.visits,
      pageViews: total.pageViews,
      topPages: split(total.pageViews, [
        ["/", 46],
        ["/usluge", 21],
        ["/kontakt", 15],
        ["/o-nama", 11],
        ["/cjenovnik", 7],
      ]),
      countries: split(total.visits, [
        ["ME", 58],
        ["RS", 17],
        ["DE", 11],
        ["BA", 8],
        ["HR", 6],
      ]),
      referrers: split(total.visits, [
        ["", 44],
        ["google.com", 37],
        ["instagram.com", 12],
        ["facebook.com", 7],
      ]),
      devices: split(total.visits, [
        ["mobile", 67],
        ["desktop", 29],
        ["tablet", 4],
      ]),
      browsers: split(total.visits, [
        ["Chrome", 48],
        ["Safari", 39],
        ["Firefox", 8],
        ["Edge", 5],
      ]),
      loadTimeMs: { p50: 820, p75: 1340 },
      updatedAt: iso(Math.floor(s.now / 3_600_000) * 3_600_000),
    };
  }

  /** Heute bis jetzt gegen gestern bis zur gleichen Uhrzeit. */
  async getVisitorsToday(ctx: Ctx): Promise<PortalVisitorsToday> {
    const s = this.scope(ctx);
    const part = (s.now - s.todayNo * DAY_MS) / DAY_MS;
    const sites = this.sites(s)
      .filter((site) => this.hasAnalytics(s, site))
      .map((site) => {
        const now = this.visitsOn(s, site, s.todayNo);
        const yesterday = this.visitsOn(s, site, s.todayNo - 1);
        return {
          siteId: site.analytics?.siteId ?? "",
          host: site.domain,
          visits: now.visits,
          pageViews: now.pageViews,
          visitsBefore: Math.floor(yesterday.visits * part),
          euExcluded: s.cases.has("eu_excluded"),
        };
      });
    const local = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Podgorica",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(s.now));
    const pick = (type: string) => local.find((p) => p.type === type)?.value ?? "";
    return {
      date: sites.length ? `${pick("year")}-${pick("month")}-${pick("day")}` : null,
      until: sites.length ? `${pick("hour")}:00` : null,
      source: "live",
      total: sum(sites.map((x) => x.visits)),
      totalBefore: sum(sites.map((x) => x.visitsBefore)),
      sites,
    };
  }

  async getDomains(ctx: Ctx): Promise<PortalDomains> {
    const s = this.scope(ctx);
    return {
      items: this.sites(s).map((site) => {
        const candidates = [site.domainExpiresInDays, site.sslValidInDays].filter((d): d is number => d !== null);
        return {
          name: site.domain,
          expiresAt: site.domainExpiresInDays === null ? null : dayString(s.todayNo + site.domainExpiresInDays),
          sslValidTo: site.sslValidInDays === null ? null : iso(at(s.todayNo, site.sslValidInDays, 21, 59)), // 22:59 in Podgorica (Winterzeit) – gleicher Tag wie nextExpiry
          // Tage bis zum früheren der beiden Daten
          daysLeft: candidates.length ? Math.min(...candidates) : null,
        };
      }),
    };
  }

  async getMaintenance(ctx: Ctx): Promise<PortalMaintenance> {
    const s = this.scope(ctx);
    const result: PortalMaintenance = { upcoming: [], past: [] };
    if (s.empty) return result;
    for (const m of s.def.maintenance) {
      const startsAt = rel(s.todayNo, m.start);
      const endsAt = startsAt + m.minutes * 60_000;
      const base = { project: m.project, title: m.title, startsAt: iso(startsAt), endsAt: iso(endsAt) };
      if (endsAt <= s.now) result.past.push({ ...base, status: "completed" });
      else result.upcoming.push({ ...base, status: startsAt <= s.now ? "active" : "scheduled" });
    }
    result.upcoming.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    result.past.sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return result;
  }

  private appDownloads(s: Scope, app: MockCustomer["apps"][number], fromNo: number, toNo: number): number {
    if (app.downloadsPerDay === null) return 0;
    let total = 0;
    for (let d = fromNo; d <= toNo; d++) total += dailyValue(app.seed, d, app.downloadsPerDay, s.now);
    return total;
  }

  private appActive(s: Scope, app: MockCustomer["apps"][number], dayNo: number): number | null {
    return app.activePerDay === null ? null : dailyValue(app.seed + 1000, dayNo, app.activePerDay, s.now);
  }

  async getApps(ctx: Ctx): Promise<PortalApps> {
    const s = this.scope(ctx);
    if (s.empty) return { items: [] };
    return {
      items: s.def.apps.map((app) => {
        const last30 = this.appDownloads(s, app, s.todayNo - 29, s.todayNo);
        const prev30 = this.appDownloads(s, app, s.todayNo - 59, s.todayNo - 30);
        const peak = (n: number) => {
          let max = 0;
          for (let d = s.todayNo - n + 1; d <= s.todayNo; d++) max = Math.max(max, this.appActive(s, app, d) ?? 0);
          return max;
        };
        return {
          appId: app.appId,
          projectId: app.projectId,
          name: app.name,
          platform: app.platform,
          version: app.version,
          published: app.published,
          rating: app.rating,
          ratingCount: app.ratingCount,
          storeUrl: app.storeUrl,
          downloads:
            app.downloadsPerDay === null
              ? null
              : {
                  last30Days: last30,
                  previous30Days: prev30,
                  total: app.downloadsBeforeWindow === null ? null : app.downloadsBeforeWindow + prev30 + last30,
                },
          // verschiedene Geräte über mehrere Tage: mehr als der beste Einzeltag, nie die Summe der Tage
          activeDevices:
            app.activePerDay === null
              ? null
              : { last7Days: Math.round(peak(7) * 1.4), last30Days: Math.round(peak(30) * 1.9) },
          // ⏳ Store-Weg, Gruppe, Bewertungen (Fall „no_store“: so, wie das Control Center heute liefert)
          ...(s.cases.has("no_store")
            ? {}
            : {
                group: app.group ?? null,
                // wie im Control Center: nie null – ohne Angabe aus „veröffentlicht“ abgeleitet
                store: app.store
                  ? {
                      state: app.store.state,
                      since: app.store.since ? iso(rel(s.todayNo, app.store.since)) : null,
                      version: app.store.version,
                      releaseAt: app.store.releaseAt ? iso(rel(s.todayNo, app.store.releaseAt)) : null,
                      liveVersion: app.store.liveVersion,
                      liveSince: app.store.liveSince ? iso(rel(s.todayNo, app.store.liveSince)) : null,
                    }
                  : {
                      state: app.published ? ("live" as const) : ("testing" as const),
                      since: null,
                      version: app.version,
                      releaseAt: null,
                      liveVersion: app.published ? app.version : null,
                      liveSince: null,
                    },
                latestReviews: (app.reviews ?? []).slice(0, 3).map((r) => ({ ...r, date: iso(rel(s.todayNo, r.date)) })),
              }),
        };
      }),
    };
  }

  async getAppUsage(ctx: Ctx, days: number): Promise<PortalAppUsage> {
    const s = this.scope(ctx);
    const n = clampDays(days, 7, 180);
    return {
      days: n,
      apps: (s.empty ? [] : s.def.apps).map((app) => {
        const daily = [];
        for (let d = s.todayNo - n + 1; d <= s.todayNo; d++) {
          daily.push({
            day: dayString(d),
            downloads: app.downloadsPerDay === null ? null : dailyValue(app.seed, d, app.downloadsPerDay, s.now),
            activeDevices: this.appActive(s, app, d),
          });
        }
        return { appId: app.appId, name: app.name, platform: app.platform, daily };
      }),
    };
  }

  async getActivity(ctx: Ctx, days: number): Promise<PortalActivity> {
    const s = this.scope(ctx);
    const n = clampDays(days, 7, 180);
    const byProject = new Map<string, PortalActivity["projects"][number]>();
    for (const metric of s.empty ? [] : s.def.metrics) {
      const project = s.def.projects.find((p) => p.id === metric.projectId);
      if (!project) continue;
      const from = s.todayNo - n + 1;
      const daily = [];
      for (let d = from; d <= s.todayNo; d++) {
        daily.push({ day: dayString(d), value: dailyValue(metric.seed, d, metric.perDay, s.now) });
      }
      let previous = 0;
      for (let d = from - n; d < from; d++) previous += dailyValue(metric.seed, d, metric.perDay, s.now);
      const entry = byProject.get(project.id) ?? { projectId: project.id, project: project.name, metrics: [] };
      entry.metrics.push({
        key: metric.key,
        name: metric.name,
        total: sum(daily.map((d) => d.value)),
        totalPrevious: previous,
        daily,
      });
      byProject.set(project.id, entry);
    }
    return { days: n, projects: [...byProject.values()] };
  }

  /** Rechnungen dieses Kunden: die Beispiele plus die, die ApexStack zu einem angenommenen Angebot bestätigt hat. */
  private invoices(s: Scope): PortalInvoice[] {
    if (s.empty) return [];
    const seeds = s.def.invoices.map((inv): PortalInvoice => ({
      number: inv.number,
      issueDate: dayString(s.todayNo + inv.issuedInDays),
      dueDate: dayString(s.todayNo + inv.dueInDays),
      status: inv.status,
      totalCents: inv.totalCents,
      paidCents: inv.paidCents,
      currency: inv.currency,
      project: inv.project,
    }));
    const prefix = `${s.def.key}:`;
    const made = Object.entries(s.state.offers).flatMap(([name, answer]) =>
      name.startsWith(prefix) && answer.invoice ? [answer.invoice] : [],
    );
    return [...seeds, ...made].sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }

  async getInvoices(ctx: Ctx): Promise<PortalInvoices> {
    return { items: this.invoices(this.scope(ctx)) };
  }

  async getInvoicePdf(ctx: Ctx, number: string): Promise<BinaryFile> {
    const s = this.scope(ctx);
    // nur unter den Rechnungen DIESES Kunden suchen
    const invoice = this.invoices(s).find((i) => i.number === number);
    if (!invoice) throw new CcError("not_found");
    return {
      name: `racun-${invoice.number}.pdf`,
      mime: "application/pdf",
      data: samplePdf(["Sample invoice (mock data)", `No. ${invoice.number}`, s.def.customer.number]),
    };
  }

  /**
   * Angebote dieses Kunden: die Beispiele plus die, die zu einer Anfrage angelegt wurden
   * (`npm run mock:offer`). Stand: angenommen (Eintrag in den Beispieldaten oder im veränderlichen
   * Teil) · abgelaufen, wenn „gültig bis“ vorbei ist · sonst offen.
   */
  private offers(s: Scope): PortalOffer[] {
    if (s.empty) return [];
    const today = dayString(s.todayNo);
    const view = (
      o: Omit<MockMadeOffer, "requestId"> & { requestId: string | null },
      seeded: { acceptedAt: string; acceptedBy: string; invoiceNumber: string | null } | null,
    ): PortalOffer => {
      const answer = s.state.offers[`${s.def.key}:${o.number}`];
      const accepted = answer
        ? { acceptedAt: answer.acceptedAt, acceptedBy: answer.acceptedBy, invoiceNumber: answer.invoice?.number ?? null }
        : seeded;
      return {
        number: o.number,
        date: o.date,
        validUntil: o.validUntil,
        status: accepted ? "accepted" : o.validUntil !== null && o.validUntil < today ? "expired" : "sent",
        totalCents: o.totalCents,
        currency: o.currency,
        project: o.project,
        title: o.title,
        acceptedAt: accepted?.acceptedAt ?? null,
        acceptedBy: accepted?.acceptedBy ?? null,
        requestId: o.requestId,
        // ein Geschenk bekommt nie eine Rechnung
        invoiceNumber: o.gift ? null : (accepted?.invoiceNumber ?? null),
        gift: o.gift === true,
        valueCents: o.gift ? (o.valueCents ?? null) : null,
        description: o.description ?? null,
      };
    };
    const seeds = s.def.offers.map((o) =>
      view(
        {
          number: o.number,
          date: dayString(s.todayNo + o.dateInDays),
          validUntil: o.validInDays === null ? null : dayString(s.todayNo + o.validInDays),
          totalCents: o.totalCents,
          currency: o.currency,
          project: o.project,
          title: o.title,
          requestId: o.requestId ?? null,
          gift: o.gift === true,
          valueCents: o.valueCents ?? null,
          description: o.description ?? null,
        },
        o.accepted
          ? { acceptedAt: iso(rel(s.todayNo, o.accepted.at)), acceptedBy: o.accepted.by, invoiceNumber: o.accepted.invoiceNumber }
          : null,
      ),
    );
    const made = (s.state.madeOffers[s.def.key] ?? []).map((o) => view(o, null));
    return [...seeds, ...made].sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  }

  async getOffers(ctx: Ctx): Promise<PortalOffers> {
    return { items: this.offers(this.scope(ctx)) };
  }

  async getOfferPdf(ctx: Ctx, number: string): Promise<BinaryFile> {
    const s = this.scope(ctx);
    const offer = this.offers(s).find((o) => o.number === number);
    if (!offer) throw new CcError("not_found");
    return {
      name: `ponuda-${offer.number}.pdf`,
      mime: "application/pdf",
      data: samplePdf(["Sample offer (mock data)", `No. ${offer.number}`, s.def.customer.number]),
    };
  }

  private reportMonths(s: Scope): string[] {
    if (s.empty) return [];
    const months: string[] = [];
    let cursor = s.now;
    for (let i = 0; i < s.def.reportMonths; i++) {
      const month = previousMonth(cursor);
      months.push(month);
      cursor = Date.parse(`${month}-01T00:00:00.000Z`);
    }
    return months;
  }

  async getReports(ctx: Ctx): Promise<PortalReports> {
    return { months: this.reportMonths(this.scope(ctx)) };
  }

  /**
   * Aufbau in der Schnittstelle noch nicht verbindlich beschrieben – der Mock liefert ein Beispiel in
   * der Form, in der das Control Center den Bericht heute baut (./report.ts), nur mit Daten DIESES Kunden.
   */
  async getReport(ctx: Ctx, month: string): Promise<PortalReport> {
    const s = this.scope(ctx);
    if (!this.reportMonths(s).includes(month)) throw new CcError("not_found", { status: 404 });
    return sampleReport(s.def, month, s.now);
  }

  async getReportPdf(ctx: Ctx, month: string, lang: Lang): Promise<BinaryFile> {
    const s = this.scope(ctx);
    if (!isLang(lang)) throw new CcError("invalid", { fields: { lang: "unknown" } });
    if (!this.reportMonths(s).includes(month)) throw new CcError("not_found");
    return {
      name: `izvjestaj-${month}.pdf`,
      mime: "application/pdf",
      data: samplePdf(["Sample monthly report (mock data)", month, `${s.def.customer.number} (${lang})`]),
    };
  }

  // ---- Chat ---------------------------------------------------------------------------------

  private seedFile(s: Scope, f: MockSeedFile): PortalFile {
    return {
      id: f.id,
      name: f.name,
      sizeBytes: this.seedFileData(f).byteLength,
      mime: f.mime,
      uploadedAt: iso(rel(s.todayNo, f.uploaded)),
      uploadedBy: f.uploadedBy,
      uploaderName: f.uploaderName,
      projectId: f.projectId,
      category: f.category,
    };
  }

  private seedFileData(f: MockSeedFile): Uint8Array {
    return f.kind === "svg" ? sampleSvg("Logo") : samplePdf(["Sample file (mock data)", f.name]);
  }

  /** Alle Dateien dieses Kunden: Beispiele plus Hochgeladenes, neueste zuerst. */
  private files(s: Scope): PortalFile[] {
    if (s.empty) return [];
    const seeds = s.def.files.map((f) => this.seedFile(s, f));
    const uploaded = s.state.files[s.def.key] ?? [];
    return [...seeds, ...uploaded].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }

  /** Alle Nachrichten dieses Kunden, älteste zuerst. */
  private messages(s: Scope): ChatMessage[] {
    if (s.empty) return [];
    const files = this.files(s);
    const seeds: ChatMessage[] = s.def.chat.map((m) => ({
      id: m.id,
      at: iso(rel(s.todayNo, m.sent)),
      from: m.from,
      authorName: m.authorName,
      text: m.text,
      attachments: m.fileIds.flatMap((id) => {
        const f = files.find((x) => x.id === id);
        return f ? [{ fileId: f.id, name: f.name, sizeBytes: f.sizeBytes, mime: f.mime }] : [];
      }),
    }));
    const added = s.state.chat[s.def.key]?.messages ?? [];
    return [...seeds, ...added];
  }

  private unread(s: Scope, messages: ChatMessage[]): number {
    const marker = s.state.chat[s.def.key]?.customerReadUpTo ?? null;
    const read = marker ? BigInt(marker) : -1n;
    return messages.filter((m) => m.from === "apexstack" && BigInt(m.id) > read).length;
  }

  /** Höchste Kunden-Nachricht, die ApexStack gelesen hat: fester Stand der Beispiele oder der eingespielte. */
  private readUpTo(s: Scope): string | null {
    const seeded = s.def.apexReadUpTo;
    const played = s.state.chat[s.def.key]?.apexReadUpTo ?? null;
    if (seeded === null) return played;
    if (played === null) return seeded;
    return BigInt(played) > BigInt(seeded) ? played : seeded;
  }

  /**
   * Idempotency-Key wie im Control Center: gleicher Schlüssel je Panel-Benutzer innerhalb von 24 h
   * → dieselbe Antwort ohne neue Wirkung; derselbe Schlüssel für einen anderen Pfad → 409.
   */
  private replayed<T>(state: MockState, s: Scope, path: string, key: string | undefined): T | undefined {
    if (!key || !IDEMPOTENCY_KEY.test(key)) return undefined;
    const entry = state.idempotency?.[`${s.user.id}:${key}`];
    if (!entry || Date.parse(entry.at) <= Date.now() - IDEMPOTENCY_TTL_MS) return undefined;
    if (entry.path !== path) throw new CcError("conflict", { status: 409 });
    return entry.result as T;
  }

  private remember(state: MockState, s: Scope, path: string, key: string | undefined, result: unknown): void {
    if (!key || !IDEMPOTENCY_KEY.test(key)) return;
    const all = (state.idempotency ??= {});
    const cutoff = Date.now() - IDEMPOTENCY_TTL_MS;
    for (const [name, entry] of Object.entries(all)) if (Date.parse(entry.at) <= cutoff) delete all[name];
    all[`${s.user.id}:${key}`] = { path, at: iso(Date.now()), result };
  }

  /** NEUESTE zuerst; ältere über `before` (Zeiger = Kennung einer Nachricht). */
  async getChat(ctx: Ctx, before?: string, limit = 50): Promise<PortalChat> {
    const s = this.scope(ctx);
    if (before !== undefined && !CHAT_ID.test(before)) throw new CcError("invalid", { status: 400, fields: { before: "format" } });
    const n = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.trunc(limit))) : 50;
    // Gesucht wird ausschließlich unter den Nachrichten DIESES Kunden; `before` ist nur eine Grenze.
    const older = this.messages(s).filter((m) => before === undefined || BigInt(m.id) < BigInt(before));
    const start = Math.max(0, older.length - n);
    return { items: older.slice(start).reverse(), hasMore: start > 0 };
  }

  /** Nachrichten nach `after`, ÄLTESTE zuerst, höchstens 100; ohne `after` die letzten 100. */
  async getChatUpdates(ctx: Ctx, after?: string | null): Promise<PortalChatUpdates> {
    const s = this.scope(ctx);
    if (after !== undefined && after !== null && !CHAT_ID.test(after)) {
      throw new CcError("invalid", { status: 400, fields: { after: "format" } });
    }
    const all = this.messages(s);
    const items = after ? all.filter((m) => BigInt(m.id) > BigInt(after)).slice(0, 100) : all.slice(-100);
    return { items, unread: this.unread(s, all), readUpTo: s.empty ? null : this.readUpTo(s) };
  }

  async sendChatMessage(ctx: Ctx, text: string, fileIds: string[] = [], idempotencyKey?: string): Promise<ChatMessage> {
    const s = this.scope(ctx);
    const again = this.replayed<ChatMessage>(s.state, s, "/chat/messages", idempotencyKey);
    if (again) return again;
    const clean = text.replace(/\r\n/g, "\n").trim();
    if (clean.length > 4000) throw new CcError("invalid", { status: 400, fields: { text: "too_long" } });
    if (fileIds.length > MAX_ATTACHMENTS) throw new CcError("invalid", { status: 400, fields: { fileIds: "too_many" } });
    if (clean.length === 0 && fileIds.length === 0) throw new CcError("invalid", { status: 400, fields: { text: "required" } });
    const files = this.files(s);
    const attachments = fileIds.map((id) => {
      const f = files.find((x) => x.id === id);
      // fremde oder unbekannte Datei: gibt es für diesen Kunden nicht → 400
      if (!f) throw new CcError("invalid", { status: 400, fields: { fileIds: "unknown" } });
      return { fileId: f.id, name: f.name, sizeBytes: f.sizeBytes, mime: f.mime };
    });
    return mutateMockState((state) => {
      // zwei gleichzeitige Aufrufe mit demselben Schlüssel: der zweite bekommt die Nachricht des ersten
      const replay = this.replayed<ChatMessage>(state, s, "/chat/messages", idempotencyKey);
      if (replay) return replay;
      const message: ChatMessage = {
        id: String(state.chatSeq),
        at: iso(Date.now()),
        from: "customer",
        authorName: s.user.name,
        text: clean,
        attachments,
      };
      state.chatSeq += 1;
      const chat = (state.chat[s.def.key] ??= { messages: [], customerReadUpTo: null });
      chat.messages.push(message);
      this.remember(state, s, "/chat/messages", idempotencyKey, message);
      return message;
    });
  }

  /** Markiert Nachrichten von ApexStack bis einschließlich `upTo` als gelesen (nie zurück). */
  async markChatRead(ctx: Ctx, upTo: string): Promise<void> {
    const s = this.scope(ctx);
    if (!CHAT_ID.test(upTo)) throw new CcError("invalid", { status: 400, fields: { upTo: "format" } });
    mutateMockState((state) => {
      const chat = (state.chat[s.def.key] ??= { messages: [], customerReadUpTo: null });
      if (!chat.customerReadUpTo || BigInt(upTo) > BigInt(chat.customerReadUpTo)) chat.customerReadUpTo = upTo;
    });
  }

  // ---- Dateien ------------------------------------------------------------------------------

  async getFiles(ctx: Ctx, projectId?: string): Promise<PortalFiles> {
    const s = this.scope(ctx);
    const all = this.files(s);
    if (projectId === undefined) return { items: all };
    if (!s.def.projects.some((p) => p.id === projectId)) throw new CcError("not_found");
    return { items: all.filter((f) => f.projectId === projectId) };
  }

  async downloadFile(ctx: Ctx, id: string): Promise<BinaryFile> {
    const s = this.scope(ctx);
    const file = this.files(s).find((f) => f.id === id);
    if (!file) throw new CcError("not_found");
    const seed = s.def.files.find((f) => f.id === id);
    const data = seed ? this.seedFileData(seed) : readMockFile(id);
    if (!data) throw new CcError("not_found");
    return { name: file.name, mime: file.mime, data };
  }

  async uploadFile(ctx: Ctx, input: UploadInput): Promise<PortalFile> {
    const s = this.scope(ctx);
    const again = this.replayed<PortalFile>(s.state, s, "/files", input.idempotencyKey);
    if (again) return again;
    if (input.data.byteLength > MAX_FILE_BYTES) throw new CcError("too_large");
    const name = cleanFileName(input.name);
    const extension = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
    const allowed = ALLOWED_TYPES[input.mime];
    if (!name || input.data.byteLength === 0) throw new CcError("invalid", { fields: { file: "required" } });
    if (!allowed || !allowed.includes(extension) || !contentMatches(input.mime, input.data)) {
      throw new CcError("unsupported_type");
    }
    const projectId = input.projectId ?? null;
    if (projectId !== null && !s.def.projects.some((p) => p.id === projectId)) {
      throw new CcError("invalid", { fields: { projectId: "unknown" } });
    }
    const file: PortalFile = {
      id: randomUUID(),
      name,
      sizeBytes: input.data.byteLength,
      mime: input.mime,
      uploadedAt: iso(Date.now()),
      uploadedBy: "customer",
      uploaderName: s.user.name,
      projectId,
      category: input.category ?? "material",
    };
    writeMockFile(file.id, input.data);
    mutateMockState((state) => {
      (state.files[s.def.key] ??= []).push(file);
      this.remember(state, s, "/files", input.idempotencyKey, file);
    });
    return file;
  }

  // ---- Angebote, Freigaben ------------------------------------------------------------------

  async acceptOffer(ctx: Ctx, number: string): Promise<PortalOffer> {
    const s = this.scope(ctx);
    const offer = this.offers(s).find((o) => o.number === number);
    if (!offer) throw new CcError("not_found", { status: 404 });
    if (offer.status !== "sent") throw new CcError("conflict", { status: 409 });
    const acceptedAt = iso(Date.now());
    const stateKey = `${s.def.key}:${number}`;
    // Wie im Control Center vorgesehen (Leos Entscheidung 24.11.2026): Die Annahme allein erzeugt
    // KEINE Rechnung. Sie entsteht erst, wenn Leo sie in der App bestätigt (confirmMockInvoice) –
    // bis dahin ist `invoiceNumber` null. Die zugehörige Anfrage gilt als angenommen (siehe requests()).
    // Fall „auto_invoice“: so, als wäre im Control Center „automatisch“ eingestellt – dann kommt die
    // Rechnung schon mit der Annahme, und das Panel muss auch das verstehen.
    // Ein Geschenk („Poklon“) bekommt nie eine Rechnung – auch nicht bei „automatisch“.
    const auto = s.cases.has("auto_invoice") && offer.gift !== true;
    const invoiceNumber = mutateMockState((state): string | null => {
      if (state.offers[stateKey]) throw new CcError("conflict", { status: 409 });
      const invoice = auto ? newMockInvoice(state, offer, s.todayNo) : null;
      state.offers[stateKey] = { acceptedAt, acceptedBy: s.user.name, ...(invoice ? { invoice } : {}) };
      return invoice?.number ?? null;
    });
    return { ...offer, status: "accepted", acceptedAt, acceptedBy: s.user.name, invoiceNumber };
  }

  // ---- Anfragen „Dodaci“: Zusätze und Änderungen ----------------------------------------------

  /**
   * Alle Anfragen dieses Kunden, neueste zuerst: die Beispiele plus die im Panel angelegten.
   * Der Stand folgt dem Angebot: angenommen → „accepted“ (mit der Rechnung, sobald ApexStack sie
   * bestätigt hat – bis dahin ohne), abgelaufen oder abgelehnt → „declined“.
   * Kostenlos (`gift`): das Angebot ist ein Geschenk – oder ApexStack hat ohne Angebot kostenlos
   * angenommen (Stand „accepted“ steht dann direkt an der Anfrage).
   */
  private requests(s: Scope): PortalRequest[] {
    if (s.empty) return [];
    const files = this.files(s);
    const offers = this.offers(s);
    const view = (
      r: MockStoredRequest,
      seed: Pick<MockRequest, "status" | "offerNumber" | "reply" | "work" | "messages"> | null,
    ): PortalRequest => {
      const change = s.state.requestChanges[`${s.def.key}:${r.id}`];
      let status: RequestStatus = change?.status ?? seed?.status ?? "sent";
      const offerNumber = change?.offerNumber ?? seed?.offerNumber ?? null;
      let invoiceNumber: string | null = null;
      const offer = offerNumber === null ? undefined : offers.find((o) => o.number === offerNumber);
      // „accepted“ direkt an der Anfrage = ohne Angebot kostenlos angenommen
      const gift = status === "accepted" || offer?.gift === true;
      if (offer && status === "offered") {
        if (offer.status === "accepted") {
          status = "accepted";
          invoiceNumber = offer.invoiceNumber ?? null;
        } else if (offer.status !== "sent") {
          status = "declined";
        }
      }
      // Arbeitsstand nur bei angenommenen Anfragen; „open“, bis ApexStack ihn ändert
      const work: RequestWork | null =
        status === "accepted" ? (s.state.requestWork[`${s.def.key}:${r.id}`] ?? seed?.work ?? "open") : null;
      // Offen zum Antworten: solange die Anfrage läuft (sent/offered/accepted) und die Arbeit nicht fertig ist
      const canMessage =
        (status === "sent" || status === "offered" || status === "accepted") && work !== "done";
      return {
        id: r.id,
        ref: r.id,
        projectId: r.projectId,
        project: s.def.projects.find((p) => p.id === r.projectId)?.name ?? "",
        items: r.items.map((item) => ({ code: item.code, title: item.title })),
        note: r.note,
        files: r.fileIds.flatMap((id) => {
          const f = files.find((x) => x.id === id);
          return f ? [{ fileId: f.id, name: f.name }] : [];
        }),
        status,
        createdAt: r.createdAt,
        createdBy: r.createdBy,
        offerNumber,
        invoiceNumber,
        gift,
        reply: change?.reply ?? seed?.reply ?? null,
        work,
        messages: thread(seed?.messages, s.state.requestMessages[`${s.def.key}:${r.id}`], s.todayNo),
        canMessage,
      };
    };
    const seeds = s.def.requests.map((r) =>
      view(
        {
          id: r.id,
          projectId: r.projectId,
          items: r.items,
          note: r.note,
          fileIds: r.fileIds,
          createdAt: iso(rel(s.todayNo, r.created)),
          createdBy: r.createdBy,
        },
        r,
      ),
    );
    const added = (s.state.requests[s.def.key] ?? []).map((r) => view(r, null));
    return [...seeds, ...added].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }

  async getRequests(ctx: Ctx): Promise<PortalRequests> {
    return { items: this.requests(this.scope(ctx)) };
  }

  /**
   * POST /requests – Regeln wie in der Vorgabe: Das Projekt gehört dem Kunden (sonst 404), 1–8
   * Einträge, Text höchstens 2000 Zeichen, höchstens 10 Dateien und alle vom selben Kunden (sonst 404).
   */
  async createRequest(ctx: Ctx, input: RequestInput, idempotencyKey?: string): Promise<PortalRequest> {
    const s = this.scope(ctx);
    const again = this.replayed<PortalRequest>(s.state, s, "/requests", idempotencyKey);
    if (again) return again;
    // gesucht wird nur unter den Projekten DIESES Kunden – ein fremdes gibt es hier schlicht nicht
    const project = s.empty ? undefined : s.def.projects.find((p) => p.id === input.projectId);
    if (!project) throw new CcError("not_found", { status: 404 });

    const rawItems: unknown[] = Array.isArray(input.items) ? input.items : [];
    if (rawItems.length < 1) throw new CcError("invalid", { status: 400, fields: { items: "required" } });
    if (rawItems.length > MAX_REQUEST_ITEMS) throw new CcError("invalid", { status: 400, fields: { items: "too_many" } });
    const items = rawItems.map((raw) => {
      const item = raw as { code?: unknown; title?: unknown } | null;
      const code = typeof item?.code === "string" ? item.code : "";
      const title = typeof item?.title === "string" ? item.title.trim() : "";
      if (!REQUEST_CODE.test(code) || title.length < 1 || title.length > MAX_REQUEST_TITLE) {
        throw new CcError("invalid", { status: 400, fields: { items: "format" } });
      }
      return { code, title };
    });
    const note = (input.note ?? "").replace(/\r\n?/g, "\n").trim();
    if (note.length > MAX_REQUEST_NOTE) throw new CcError("invalid", { status: 400, fields: { note: "too_long" } });
    const fileIds = [...new Set(input.fileIds ?? [])];
    if (fileIds.length > MAX_ATTACHMENTS) throw new CcError("invalid", { status: 400, fields: { fileIds: "too_many" } });
    const files = this.files(s);
    const attached = fileIds.map((id) => {
      const f = files.find((x) => x.id === id);
      // fremde oder unbekannte Datei: gibt es für diesen Kunden nicht → 404
      if (!f) throw new CcError("not_found", { status: 404 });
      return { fileId: f.id, name: f.name };
    });

    return mutateMockState((state) => {
      // zwei gleichzeitige Aufrufe mit demselben Schlüssel: der zweite bekommt die Anfrage des ersten
      const replay = this.replayed<PortalRequest>(state, s, "/requests", idempotencyKey);
      if (replay) return replay;
      const stored: MockStoredRequest = {
        id: `Z-${state.docSeq}`,
        projectId: project.id,
        items,
        note: note.length ? note : null,
        fileIds,
        createdAt: iso(Date.now()),
        createdBy: s.user.name,
      };
      state.docSeq += 1;
      (state.requests[s.def.key] ??= []).push(stored);
      const request: PortalRequest = {
        id: stored.id,
        ref: stored.id,
        projectId: stored.projectId,
        project: project.name,
        items,
        note: stored.note,
        files: attached,
        status: "sent",
        createdAt: stored.createdAt,
        createdBy: stored.createdBy,
        offerNumber: null,
        invoiceNumber: null,
        gift: false,
        reply: null,
        work: null,
        messages: [],
        canMessage: true,
      };
      this.remember(state, s, "/requests", idempotencyKey, request);
      return request;
    });
  }

  /** POST /requests/:id/withdraw – nur aus dem Stand „sent“, sonst 409. Fremde Kennung: 404. */
  async withdrawRequest(ctx: Ctx, id: string): Promise<PortalRequest> {
    const s = this.scope(ctx);
    const request = REQUEST_ID.test(id) ? this.requests(s).find((r) => r.id === id) : undefined;
    if (!request) throw new CcError("not_found", { status: 404 });
    if (request.status !== "sent") throw new CcError("conflict", { status: 409 });
    const stateKey = `${s.def.key}:${id}`;
    mutateMockState((state) => {
      const now = state.requestChanges[stateKey];
      if (now && now.status !== "sent") throw new CcError("conflict", { status: 409 });
      state.requestChanges[stateKey] = { status: "closed" };
    });
    return { ...request, status: "closed", canMessage: false };
  }

  /** Sicht auf die Daten eines Beispielkunden ohne Panel-Benutzer – nur für die Werkzeuge der Skripte und Tests. */
  private toolScope(customerKey: MockCustomerKey): Scope {
    const def = MOCK_CUSTOMERS[customerKey];
    const now = Date.now();
    const nobody: MockPortalUser = {
      id: "",
      customerKey,
      keyHash: "",
      name: "",
      email: "",
      status: "active",
      language: def.customer.language,
      emailNotifications: false,
      createdAt: iso(now),
    };
    return { def, user: nobody, state: loadMockState(), now, todayNo: dayNumber(now), cases: new Set(), empty: false };
  }

  /** Für Skripte und Tests: Anfragen eines Beispielkunden, ohne Panel-Benutzer (kein Teil der Datenschicht). */
  requestsOfCustomer(customerKey: MockCustomerKey): PortalRequest[] {
    return this.requests(this.toolScope(customerKey));
  }

  /** Für Skripte und Tests: Angebote eines Beispielkunden, ohne Panel-Benutzer (kein Teil der Datenschicht). */
  offersOfCustomer(customerKey: MockCustomerKey): PortalOffer[] {
    return this.offers(this.toolScope(customerKey));
  }

  // ---- Fehlermeldungen „Prijava greške“ -------------------------------------------------------

  /**
   * Alle Fehlermeldungen dieses Kunden: die Beispiele plus die im Panel angelegten. Offene zuerst
   * (gemeldet, in Arbeit), dann neueste zuerst.
   */
  private issues(s: Scope): PortalIssue[] {
    if (s.empty) return [];
    const files = this.files(s);
    const view = (
      r: MockStoredIssue,
      seed: (Pick<MockIssue, "status" | "reply" | "messages"> & { updatedAt: string }) | null,
    ): PortalIssue => {
      const change = s.state.issueChanges[`${s.def.key}:${r.id}`];
      const status: IssueStatus = change?.status ?? seed?.status ?? "reported";
      const updatedAt = change?.updatedAt ?? seed?.updatedAt ?? r.createdAt;
      // Offen zum Antworten: gemeldet oder in Arbeit (nicht mehr, wenn behoben oder abgelehnt)
      const canMessage = status === "reported" || status === "in_progress";
      return {
        id: r.id,
        projectId: r.projectId,
        project: s.def.projects.find((p) => p.id === r.projectId)?.name ?? "",
        title: r.title,
        description: r.description,
        where: r.where,
        severity: r.severity,
        files: r.fileIds.flatMap((id) => {
          const f = files.find((x) => x.id === id);
          return f ? [{ fileId: f.id, name: f.name }] : [];
        }),
        status,
        createdAt: r.createdAt,
        createdBy: r.createdBy,
        updatedAt,
        resolvedAt: change ? change.resolvedAt : status === "resolved" ? updatedAt : null,
        reply: change ? change.reply : (seed?.reply ?? null),
        messages: thread(seed?.messages, s.state.issueMessages[`${s.def.key}:${r.id}`], s.todayNo),
        canMessage,
      };
    };
    const seeds = s.def.issues.map((r) =>
      view(
        {
          id: r.id,
          projectId: r.projectId,
          title: r.title,
          description: r.description,
          where: r.where,
          severity: r.severity,
          fileIds: r.fileIds,
          createdAt: iso(rel(s.todayNo, r.created)),
          createdBy: r.createdBy,
        },
        { status: r.status, reply: r.reply, messages: r.messages, updatedAt: iso(rel(s.todayNo, r.updated)) },
      ),
    );
    const added = (s.state.issues[s.def.key] ?? []).map((r) => view(r, null));
    const open = (i: PortalIssue) => i.status === "reported" || i.status === "in_progress";
    return [...seeds, ...added].sort(
      (a, b) => Number(open(b)) - Number(open(a)) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
  }

  async getIssues(ctx: Ctx): Promise<PortalIssues> {
    return { items: this.issues(this.scope(ctx)) };
  }

  /**
   * POST /issues – Regeln wie in der Vorgabe: Das Projekt gehört dem Kunden (sonst 404), Titel 3–120
   * Zeichen, Beschreibung 10–4000, „wo“ höchstens 300, höchstens 10 Dateien und alle vom selben
   * Kunden (sonst 404). Kein Angebot, keine Rechnung.
   */
  async createIssue(ctx: Ctx, input: IssueInput, idempotencyKey?: string): Promise<PortalIssue> {
    const s = this.scope(ctx);
    const again = this.replayed<PortalIssue>(s.state, s, "/issues", idempotencyKey);
    if (again) return again;
    // gesucht wird nur unter den Projekten DIESES Kunden – ein fremdes gibt es hier schlicht nicht
    const project = s.empty ? undefined : s.def.projects.find((p) => p.id === input.projectId);
    if (!project) throw new CcError("not_found", { status: 404 });

    const bad = (fields: Record<string, string>) => new CcError("invalid", { status: 400, fields });
    const title = typeof input.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
    if (title.length < ISSUE_TITLE.min) throw bad({ title: "too_short" });
    if (title.length > ISSUE_TITLE.max) throw bad({ title: "too_long" });
    const description = typeof input.description === "string" ? input.description.replace(/\r\n?/g, "\n").trim() : "";
    if (description.length < ISSUE_DESCRIPTION.min) throw bad({ description: "too_short" });
    if (description.length > ISSUE_DESCRIPTION.max) throw bad({ description: "too_long" });
    const where = typeof input.where === "string" ? input.where.replace(/\s+/g, " ").trim() : "";
    if (where.length > MAX_ISSUE_WHERE) throw bad({ where: "too_long" });
    if (!ISSUE_SEVERITIES.includes(input.severity)) throw bad({ severity: "unknown" });
    const fileIds = [...new Set(input.fileIds ?? [])];
    if (fileIds.length > MAX_ATTACHMENTS) throw bad({ fileIds: "too_many" });
    const files = this.files(s);
    const attached = fileIds.map((id) => {
      const f = files.find((x) => x.id === id);
      // fremde oder unbekannte Datei: gibt es für diesen Kunden nicht → 404
      if (!f) throw new CcError("not_found", { status: 404 });
      return { fileId: f.id, name: f.name };
    });

    return mutateMockState((state) => {
      // zwei gleichzeitige Aufrufe mit demselben Schlüssel: der zweite bekommt die Meldung des ersten
      const replay = this.replayed<PortalIssue>(state, s, "/issues", idempotencyKey);
      if (replay) return replay;
      const stored: MockStoredIssue = {
        id: `G-${state.docSeq}`,
        projectId: project.id,
        title,
        description,
        where: where.length ? where : null,
        severity: input.severity,
        fileIds,
        createdAt: iso(Date.now()),
        createdBy: s.user.name,
      };
      state.docSeq += 1;
      (state.issues[s.def.key] ??= []).push(stored);
      const issue: PortalIssue = {
        id: stored.id,
        projectId: stored.projectId,
        project: project.name,
        title,
        description,
        where: stored.where,
        severity: stored.severity,
        files: attached,
        status: "reported",
        createdAt: stored.createdAt,
        createdBy: stored.createdBy,
        updatedAt: stored.createdAt,
        resolvedAt: null,
        reply: null,
        messages: [],
        canMessage: true,
      };
      this.remember(state, s, "/issues", idempotencyKey, issue);
      return issue;
    });
  }

  /**
   * POST /issues/:id/reopen – „Još ne radi“: nur aus „resolved“ oder „rejected“, sonst 409. Der
   * Kommentar ist Pflicht (5–1000 Zeichen) und geht an ApexStack; die Meldung steht danach wieder
   * auf „reported“, ohne die alte Antwort.
   */
  async reopenIssue(ctx: Ctx, id: string, comment: string): Promise<PortalIssue> {
    const s = this.scope(ctx);
    const issue = REQUEST_ID.test(id) ? this.issues(s).find((i) => i.id === id) : undefined;
    if (!issue) throw new CcError("not_found", { status: 404 });
    const text = typeof comment === "string" ? comment.replace(/\r\n?/g, "\n").trim() : "";
    if (text.length < ISSUE_COMMENT.min) throw new CcError("invalid", { status: 400, fields: { comment: "too_short" } });
    if (text.length > ISSUE_COMMENT.max) throw new CcError("invalid", { status: 400, fields: { comment: "too_long" } });
    if (issue.status !== "resolved" && issue.status !== "rejected") throw new CcError("conflict", { status: 409 });
    const stateKey = `${s.def.key}:${id}`;
    const updatedAt = iso(Date.now());
    mutateMockState((state) => {
      const now = state.issueChanges[stateKey];
      if (now && now.status !== "resolved" && now.status !== "rejected") throw new CcError("conflict", { status: 409 });
      state.issueChanges[stateKey] = {
        status: "reported",
        updatedAt,
        resolvedAt: null,
        reply: null,
        reopened: [...(now?.reopened ?? []), { at: updatedAt, by: s.user.name, comment: text }],
      };
    });
    return { ...issue, status: "reported", updatedAt, resolvedAt: null, reply: null, canMessage: true };
  }

  /** POST /requests/:id/messages – legt eine Kunden-Antwort ins Gespräch; abgeschlossen → 409, fremd → 404. */
  async sendRequestMessage(ctx: Ctx, id: string, text: string, idempotencyKey?: string): Promise<PortalRequest> {
    const s = this.scope(ctx);
    const again = this.replayed<PortalRequest>(s.state, s, "/requests/messages", idempotencyKey);
    if (again) return again;
    const message = typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
    if (message.length < TICKET_MESSAGE.min) throw new CcError("invalid", { status: 400, fields: { text: "too_short" } });
    if (message.length > TICKET_MESSAGE.max) throw new CcError("invalid", { status: 400, fields: { text: "too_long" } });
    const request = REQUEST_ID.test(id) ? this.requests(s).find((r) => r.id === id) : undefined;
    if (!request) throw new CcError("not_found", { status: 404 });
    if (!request.canMessage) throw new CcError("conflict", { status: 409 });
    const stateKey = `${s.def.key}:${id}`;
    return mutateMockState((state) => {
      const replay = this.replayed<PortalRequest>(state, s, "/requests/messages", idempotencyKey);
      if (replay) return replay;
      const entry: MockTicketMessage = {
        id: `${(state.messageSeq += 1)}`,
        at: iso(Date.now()),
        from: "customer",
        authorName: s.user.name,
        text: message,
      };
      (state.requestMessages[stateKey] ??= []).push(entry);
      const updated: PortalRequest = { ...request, messages: [...request.messages, { ...entry }] };
      this.remember(state, s, "/requests/messages", idempotencyKey, updated);
      return updated;
    });
  }

  /** POST /issues/:id/messages – legt eine Kunden-Antwort ins Gespräch; abgeschlossen → 409, fremd → 404. */
  async sendIssueMessage(ctx: Ctx, id: string, text: string, idempotencyKey?: string): Promise<PortalIssue> {
    const s = this.scope(ctx);
    const again = this.replayed<PortalIssue>(s.state, s, "/issues/messages", idempotencyKey);
    if (again) return again;
    const message = typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
    if (message.length < TICKET_MESSAGE.min) throw new CcError("invalid", { status: 400, fields: { text: "too_short" } });
    if (message.length > TICKET_MESSAGE.max) throw new CcError("invalid", { status: 400, fields: { text: "too_long" } });
    const issue = REQUEST_ID.test(id) ? this.issues(s).find((i) => i.id === id) : undefined;
    if (!issue) throw new CcError("not_found", { status: 404 });
    if (!issue.canMessage) throw new CcError("conflict", { status: 409 });
    const stateKey = `${s.def.key}:${id}`;
    return mutateMockState((state) => {
      const replay = this.replayed<PortalIssue>(state, s, "/issues/messages", idempotencyKey);
      if (replay) return replay;
      const entry: MockTicketMessage = {
        id: `${(state.messageSeq += 1)}`,
        at: iso(Date.now()),
        from: "customer",
        authorName: s.user.name,
        text: message,
      };
      (state.issueMessages[stateKey] ??= []).push(entry);
      const updated: PortalIssue = { ...issue, messages: [...issue.messages, { ...entry }] };
      this.remember(state, s, "/issues/messages", idempotencyKey, updated);
      return updated;
    });
  }

  /** Für Skripte und Tests: Fehlermeldungen eines Beispielkunden, ohne Panel-Benutzer (kein Teil der Datenschicht). */
  issuesOfCustomer(customerKey: MockCustomerKey): PortalIssue[] {
    return this.issues(this.toolScope(customerKey));
  }

  private approvals(s: Scope): PortalApproval[] {
    if (s.empty) return [];
    const files = this.files(s);
    const items = s.def.approvals.map((a): PortalApproval => {
      const answer = s.state.approvals[a.id];
      return {
        id: a.id,
        projectId: a.projectId,
        project: s.def.projects.find((p) => p.id === a.projectId)?.name ?? "",
        title: a.title,
        description: a.description,
        previewUrl: a.previewUrl,
        files: a.fileIds.flatMap((id) => {
          const f = files.find((x) => x.id === id);
          return f ? [{ fileId: f.id, name: f.name }] : [];
        }),
        status: answer?.status ?? "pending",
        requestedAt: iso(rel(s.todayNo, a.requested)),
        respondedAt: answer?.respondedAt ?? null,
        respondedBy: answer?.respondedBy ?? null,
        comment: answer?.comment ?? null,
      };
    });
    // offene zuerst, dann nach Datum
    return items.sort(
      (a, b) =>
        Number(a.status !== "pending") - Number(b.status !== "pending") || b.requestedAt.localeCompare(a.requestedAt),
    );
  }

  async getApprovals(ctx: Ctx): Promise<PortalApprovals> {
    return { items: this.approvals(this.scope(ctx)) };
  }

  async respondApproval(ctx: Ctx, id: string, decision: "approve" | "changes", comment?: string): Promise<PortalApproval> {
    const s = this.scope(ctx);
    const approval = this.approvals(s).find((a) => a.id === id);
    if (!approval) throw new CcError("not_found");
    if (approval.status !== "pending") throw new CcError("conflict");
    if (decision !== "approve" && decision !== "changes") throw new CcError("invalid", { fields: { decision: "unknown" } });
    const text = (comment ?? "").trim();
    if (text.length > 2000) throw new CcError("invalid", { fields: { comment: "too_long" } });
    if (decision === "changes" && text.length === 0) throw new CcError("invalid", { fields: { comment: "required" } });
    const answer = {
      status: decision === "approve" ? ("approved" as const) : ("changes_requested" as const),
      respondedAt: iso(Date.now()),
      respondedBy: s.user.name,
      comment: text.length ? text : null,
    };
    mutateMockState((state) => {
      if (state.approvals[id]) throw new CcError("conflict");
      state.approvals[id] = answer;
    });
    return { ...approval, ...answer };
  }

  // ---- Einstellungen ------------------------------------------------------------------------

  async updatePreferences(ctx: Ctx, patch: Partial<PortalPreferences>): Promise<PortalPreferences> {
    const s = this.scope(ctx);
    if (patch.language !== undefined && !isLang(patch.language)) {
      throw new CcError("invalid", { fields: { language: "unknown" } });
    }
    if (patch.emailNotifications !== undefined && typeof patch.emailNotifications !== "boolean") {
      throw new CcError("invalid", { fields: { emailNotifications: "type" } });
    }
    return mutateMockState((state) => {
      const user = state.portalUsers.find((u) => u.id === s.user.id);
      if (!user) throw new CcError("unauthorized", { status: 401 });
      if (patch.language !== undefined) user.language = patch.language;
      if (patch.emailNotifications !== undefined) user.emailNotifications = patch.emailNotifications;
      return { emailNotifications: user.emailNotifications, language: user.language };
    });
  }

  // ---- Startseite ---------------------------------------------------------------------------

  async getOverview(ctx: Ctx): Promise<PortalOverview> {
    const s = this.scope(ctx);
    const f = s.def.features;
    const sites = this.sites(s);
    const down = sites.flatMap((site, i) => {
      const since = this.downSince(s, i);
      return since ? [{ name: site.domain, since }] : [];
    });

    const counted = sites.filter((site) => this.hasAnalytics(s, site));
    const range = (from: number, to: number) => sum(counted.map((site) => this.visitsRange(s, site, from, to).visits));
    const visitors =
      counted.length === 0
        ? null
        : {
            today: range(s.todayNo, s.todayNo),
            last7Days: range(s.todayNo - 6, s.todayNo),
            previous7Days: range(s.todayNo - 13, s.todayNo - 7),
            last30Days: range(s.todayNo - 29, s.todayNo),
            euExcluded: s.cases.has("eu_excluded"),
          };

    const invoices = this.invoices(s);
    const unpaid = invoices.filter((i) => i.status === "open" || i.status === "partially_paid" || i.status === "overdue");

    let nextExpiry: PortalOverview["nextExpiry"] = null;
    for (const site of sites) {
      const options: Array<{ kind: "domain" | "ssl"; days: number | null }> = [
        { kind: "domain", days: site.domainExpiresInDays },
        { kind: "ssl", days: site.sslValidInDays },
      ];
      for (const option of options) {
        if (option.days === null) continue;
        if (!nextExpiry || option.days < nextExpiry.days) {
          nextExpiry = { kind: option.kind, name: site.domain, date: dayString(s.todayNo + option.days), days: option.days };
        }
      }
    }

    const maintenance = await this.getMaintenance(ctx);
    const next = maintenance.upcoming[0];
    const messages = this.messages(s);

    const status: PortalOverview["status"] =
      down.length > 0 ? "down" : nextExpiry && nextExpiry.days <= WARN_DAYS ? "warning" : "ok";

    return {
      asOf: iso(s.now),
      status,
      websites: { total: sites.length, up: sites.length - down.length, down },
      uptime30dPercent: sites.length ? round3(sum(sites.map((site) => this.uptimePercent(s, site, 30))) / sites.length) : null,
      visitors,
      invoices: f.invoices
        ? {
            openCount: unpaid.length,
            openCents: sum(unpaid.map((i) => i.totalCents - i.paidCents)),
            overdueCount: unpaid.filter((i) => i.status === "overdue").length,
            currency: invoices[0]?.currency ?? "EUR",
          }
        : null,
      nextExpiry,
      nextMaintenance: next ? { project: next.project, title: next.title, startsAt: next.startsAt } : null,
      chat: f.chat ? { unread: this.unread(s, messages) } : null,
      offers: f.offers ? { openCount: this.offers(s).filter((o) => o.status === "sent").length } : null,
      approvals: f.approvals ? { pendingCount: this.approvals(s).filter((a) => a.status === "pending").length } : null,
      // „wartet auf den Kunden“ = Angebot liegt vor
      requests: f.requests ? { openCount: this.requests(s).filter((r) => r.status === "offered").length } : null,
      // offen = gemeldet oder in Arbeit (wartet auf ApexStack)
      issues: f.issues
        ? { openCount: this.issues(s).filter((i) => i.status === "reported" || i.status === "in_progress").length }
        : null,
    };
  }
}

/** Rechnung zu einem angenommenen Angebot: offen, heute ausgestellt, Betrag und Projekt aus dem Angebot. */
function newMockInvoice(state: MockState, offer: Pick<PortalOffer, "totalCents" | "currency" | "project">, todayNo: number): PortalInvoice {
  const invoice: PortalInvoice = {
    number: `${dayString(todayNo).slice(0, 4)}-${state.docSeq}`,
    issueDate: dayString(todayNo),
    dueDate: dayString(todayNo + INVOICE_DUE_DAYS),
    status: "open",
    totalCents: offer.totalCents,
    paidCents: 0,
    currency: offer.currency,
    project: offer.project,
  };
  state.docSeq += 1;
  return invoice;
}

// ---- Werkzeuge für Skripte und Tests (kein Teil der Datenschicht) ----------------------------

export interface MockInvitationOptions {
  email?: string;
  name?: string | null;
  /** Gültigkeit in Millisekunden ab jetzt (Vorgabe 14 Tage); negativ = schon abgelaufen */
  ttlMs?: number;
}

/** Legt eine Einladung an und gibt das Token zurück – so wie es später im Link der E-Mail steht. */
export function createMockInvitation(customerKey: MockCustomerKey, options: MockInvitationOptions = {}): string {
  const def = MOCK_CUSTOMERS[customerKey];
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  mutateMockState((state) => {
    state.invitations.push({
      tokenHash: hashToken(token),
      customerKey,
      email: (options.email ?? def.invite.email).trim().toLowerCase(),
      name: options.name === undefined ? def.invite.name : options.name,
      createdAt: iso(now),
      expiresAt: iso(now + (options.ttlMs ?? INVITATION_TTL_MS)),
      redeemedAt: null,
      revoked: false,
      failures: 0,
    });
  });
  return token;
}

/** Panel-Benutzer sperren oder entsperren – wie „Sperren/Entsperren“ in der Control-Center-App. */
export function setMockUserStatus(ccUserId: string, status: "active" | "blocked"): void {
  mutateMockState((state) => {
    const user = state.portalUsers.find((u) => u.id === ccUserId);
    if (user) user.status = status;
  });
}

export interface MockReplyOptions {
  /** Vorname bei ApexStack (Vorgabe „Leo“) */
  authorName?: string;
  /** Zeitpunkt der Nachricht in Millisekunden (Vorgabe: jetzt) */
  at?: number;
  /** false = ApexStack antwortet, ohne dass die Kunden-Nachrichten als gelesen gelten */
  markRead?: boolean;
}

/**
 * Spielt eine Antwort von ApexStack in das Gespräch eines Beispielkunden ein – so, als hätte Leo
 * in der Control-Center-App geantwortet (Skript `scripts/mock-reply.ts`, Tests). Wie dort gilt:
 * Wer antwortet, hat das Gespräch geöffnet – die Kunden-Nachrichten davor sind dann gelesen.
 */
export function addMockReply(customerKey: MockCustomerKey, text: string, options: MockReplyOptions = {}): ChatMessage {
  const def = MOCK_CUSTOMERS[customerKey];
  return mutateMockState((state) => {
    const chat = (state.chat[customerKey] ??= { messages: [], customerReadUpTo: null });
    if (options.markRead !== false) {
      const read = lastCustomerMessageId(def, chat.messages);
      if (read) chat.apexReadUpTo = read;
    }
    const message: ChatMessage = {
      id: String(state.chatSeq),
      at: iso(options.at ?? Date.now()),
      from: "apexstack",
      authorName: options.authorName ?? "Leo",
      text: text.replace(/\r\n/g, "\n").trim().slice(0, 4000),
      attachments: [],
    };
    state.chatSeq += 1;
    chat.messages.push(message);
    return message;
  });
}

/** ApexStack hat das Gespräch geöffnet: alle Kunden-Nachrichten gelten als gelesen. Liefert den neuen Stand. */
export function markMockChatReadByApexStack(customerKey: MockCustomerKey): string | null {
  const def = MOCK_CUSTOMERS[customerKey];
  return mutateMockState((state) => {
    const chat = (state.chat[customerKey] ??= { messages: [], customerReadUpTo: null });
    const read = lastCustomerMessageId(def, chat.messages);
    if (read) chat.apexReadUpTo = read;
    return chat.apexReadUpTo ?? def.apexReadUpTo;
  });
}

function lastCustomerMessageId(def: MockCustomer, added: ChatMessage[]): string | null {
  const ids = [...def.chat, ...added].filter((m) => m.from === "customer").map((m) => m.id);
  return ids.reduce<string | null>((max, id) => (max === null || BigInt(id) > BigInt(max) ? id : max), null);
}

// ---- Anfragen „Dodaci“: Leos Seite im Beispielmodus ------------------------------------------

export interface MockRequestInfo {
  customerKey: MockCustomerKey;
  customerName: string;
  request: PortalRequest;
}

/** Alle Anfragen aller Beispielkunden – für `npm run mock:offer` (Liste) und Tests. */
export function listMockRequests(): MockRequestInfo[] {
  const adapter = new MockAdapter();
  return (Object.keys(MOCK_CUSTOMERS) as MockCustomerKey[]).flatMap((customerKey) =>
    adapter
      .requestsOfCustomer(customerKey)
      .map((request) => ({ customerKey, customerName: MOCK_CUSTOMERS[customerKey].customer.name, request })),
  );
}

function openMockRequest(requestId: string): MockRequestInfo {
  const found = listMockRequests().find((entry) => entry.request.id === requestId);
  if (!found) throw new Error(`Anfrage „${requestId}“ gibt es nicht.`);
  if (found.request.status !== "sent") {
    throw new Error(`Anfrage ${requestId} ist im Stand „${found.request.status}“ – das geht nur im Stand „sent“.`);
  }
  return found;
}

export interface MockOfferOptions {
  /** Titel des Angebots (Vorgabe: die Titel der gewählten Zusätze) */
  title?: string;
  /** gültig so viele Tage ab heute (Vorgabe 14); negativ = schon abgelaufen */
  validDays?: number;
  /**
   * Geschenk („Poklon“): Der Kunde zahlt nichts. Der Betrag ist dann der reguläre Wert, den der
   * Kunde durchgestrichen sieht (0 = ohne Wert); nach der Annahme entsteht keine Rechnung.
   */
  gift?: boolean;
  /** Text zum Angebot: was gemacht wird und warum es so viel kostet (höchstens 4000 Zeichen) */
  description?: string;
}

/**
 * Spielt Leos Seite: legt zu einer Anfrage im Stand „sent“ ein Angebot im Stand „sent“ an und
 * verknüpft beide – so, als hätte Leo im Control Center „Ponudu pošalji“ gewählt
 * (Skript `scripts/mock-offer.ts`, Tests). Die Anfrage steht danach auf „offered“.
 */
export function createMockOffer(
  requestId: string,
  totalCents: number,
  options: MockOfferOptions = {},
): { customerKey: MockCustomerKey; customerName: string; offer: MockMadeOffer } {
  const gift = options.gift === true;
  if (!Number.isInteger(totalCents) || totalCents < 0 || totalCents > 100_000_000 || (!gift && totalCents === 0)) {
    throw new Error(
      gift
        ? "Wert in Cent: eine ganze Zahl ab 0 (z. B. 4000 für 40,00; 0 = ohne Wert)."
        : "Betrag in Cent: eine ganze Zahl größer als 0 (z. B. 12000 für 120,00).",
    );
  }
  const { customerKey, customerName, request } = openMockRequest(requestId);
  const stateKey = `${customerKey}:${requestId}`;
  const description = (options.description ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 4000);
  const offer = mutateMockState((state) => {
    const now = state.requestChanges[stateKey];
    if (now && now.status !== "sent") throw new Error(`Anfrage ${requestId} ist nicht mehr im Stand „sent“.`);
    const todayNo = dayNumber(Date.now());
    const made: MockMadeOffer = {
      number: `P-${dayString(todayNo).slice(0, 4)}-${state.docSeq}`,
      date: dayString(todayNo),
      validUntil: dayString(todayNo + (options.validDays ?? OFFER_VALID_DAYS)),
      totalCents: gift ? 0 : totalCents,
      currency: "EUR",
      project: request.project || null,
      title: (options.title?.trim() || request.items.map((item) => item.title).join(", ")).slice(0, 200),
      requestId,
      ...(gift ? { gift: true, valueCents: totalCents > 0 ? totalCents : null } : {}),
      ...(description ? { description } : {}),
    };
    state.docSeq += 1;
    (state.madeOffers[customerKey] ??= []).push(made);
    state.requestChanges[stateKey] = { status: "offered", offerNumber: made.number };
    return made;
  });
  return { customerKey, customerName, offer };
}

/**
 * Spielt „Račun potvrdi“ im Control Center: Leo bestätigt die Rechnung zu einem angenommenen
 * Angebot. Erst damit entsteht sie (offen, kein Entwurf), steht in der Liste der Rechnungen und ist
 * an Angebot und Anfrage vermerkt. Geht nur, wenn die Anfrage „accepted“ ist und noch keine
 * Rechnung hat (Skript `scripts/mock-offer.ts --invoice`, Tests).
 */
export function confirmMockInvoice(requestId: string): {
  customerKey: MockCustomerKey;
  customerName: string;
  offerNumber: string;
  invoice: PortalInvoice;
} {
  const found = listMockRequests().find((entry) => entry.request.id === requestId);
  if (!found) throw new Error(`Anfrage „${requestId}“ gibt es nicht.`);
  const { customerKey, customerName, request } = found;
  if (request.status !== "accepted") {
    throw new Error(
      `Anfrage ${requestId} ist im Stand „${request.status}“ – eine Rechnung lässt sich erst bestätigen, wenn der Kunde das Angebot angenommen hat.`,
    );
  }
  if (request.invoiceNumber) throw new Error(`Anfrage ${requestId} hat schon die Rechnung ${request.invoiceNumber}.`);
  if (request.gift) throw new Error(`Anfrage ${requestId} ist kostenlos (Poklon) – dazu gibt es keine Rechnung.`);
  const offer = new MockAdapter().offersOfCustomer(customerKey).find((o) => o.number === request.offerNumber);
  if (!offer || offer.status !== "accepted") throw new Error(`Zur Anfrage ${requestId} gibt es kein angenommenes Angebot.`);
  const stateKey = `${customerKey}:${offer.number}`;
  const invoice = mutateMockState((state) => {
    // bei einem Angebot aus den festen Beispielen gibt es noch keinen Eintrag der Annahme
    const answer = state.offers[stateKey] ?? { acceptedAt: offer.acceptedAt ?? iso(Date.now()), acceptedBy: offer.acceptedBy ?? "" };
    if (answer.invoice) throw new Error(`Anfrage ${requestId} hat schon die Rechnung ${answer.invoice.number}.`);
    const made = newMockInvoice(state, offer, dayNumber(Date.now()));
    state.offers[stateKey] = { ...answer, invoice: made };
    return made;
  });
  return { customerKey, customerName, offerNumber: offer.number, invoice };
}

/** Spielt „Odbij“ im Control Center: Anfrage im Stand „sent“ ablehnen, mit kurzer Antwort. */
export function declineMockRequest(requestId: string, reply: string): MockRequestInfo {
  const found = openMockRequest(requestId);
  const stateKey = `${found.customerKey}:${requestId}`;
  const text = reply.replace(/\r\n?/g, "\n").trim().slice(0, 2000);
  mutateMockState((state) => {
    const now = state.requestChanges[stateKey];
    if (now && now.status !== "sent") throw new Error(`Anfrage ${requestId} ist nicht mehr im Stand „sent“.`);
    state.requestChanges[stateKey] = { status: "declined", reply: text.length ? text : null };
  });
  return { ...found, request: { ...found.request, status: "declined", reply: text.length ? text : null } };
}

/**
 * Spielt „Besplatno prihvati“ im Control Center: Leo nimmt eine Anfrage ohne Angebot kostenlos an,
 * auf Wunsch mit kurzer Antwort. Geht aus dem Stand „sent“ – und aus „declined“, wenn Leo sie selbst
 * abgelehnt hat (kein Angebot), damit sich eine versehentliche Ablehnung richtigstellen lässt.
 * Die Anfrage steht danach auf „accepted“ mit `gift`, ohne Angebot und für immer ohne Rechnung
 * (Skript `scripts/mock-offer.ts --free`, Tests).
 */
export function acceptMockRequestFree(requestId: string, reply = ""): MockRequestInfo {
  const found = listMockRequests().find((entry) => entry.request.id === requestId);
  if (!found) throw new Error(`Anfrage „${requestId}“ gibt es nicht.`);
  const { request } = found;
  const fromDeclined = request.status === "declined" && request.offerNumber === null;
  if (request.status !== "sent" && !fromDeclined) {
    throw new Error(
      `Anfrage ${requestId} ist im Stand „${request.status}“ – kostenlos annehmen geht nur aus „sent“ oder aus einer eigenen Ablehnung ohne Angebot.`,
    );
  }
  const stateKey = `${found.customerKey}:${requestId}`;
  const text = reply.replace(/\r\n?/g, "\n").trim().slice(0, 2000);
  const newReply = text.length ? text : null;
  mutateMockState((state) => {
    const now = state.requestChanges[stateKey];
    if (now && now.status !== "sent" && !(now.status === "declined" && !now.offerNumber)) {
      throw new Error(`Anfrage ${requestId} ist nicht mehr im Stand „sent“.`);
    }
    state.requestChanges[stateKey] = { status: "accepted", offerNumber: null, reply: newReply };
  });
  return {
    ...found,
    request: { ...request, status: "accepted", gift: true, offerNumber: null, invoiceNumber: null, reply: newReply, work: "open" },
  };
}

export function isMockRequestWork(value: unknown): value is RequestWork {
  return value === "open" || value === "in_progress" || value === "done";
}

/**
 * Spielt das Feld „Arbeit“ im Eingang des Control Centers: Leo setzt den Arbeitsstand einer
 * angenommenen Anfrage (offen → in Arbeit → fertig, auch zurück). Geht nur im Stand „accepted“
 * (Skript `scripts/mock-offer.ts --work`, Tests).
 */
export function setMockRequestWork(requestId: string, work: RequestWork): MockRequestInfo {
  if (!isMockRequestWork(work)) throw new Error("Arbeitsstand: open, in_progress oder done.");
  const found = listMockRequests().find((entry) => entry.request.id === requestId);
  if (!found) throw new Error(`Anfrage „${requestId}“ gibt es nicht.`);
  if (found.request.status !== "accepted") {
    throw new Error(`Anfrage ${requestId} ist im Stand „${found.request.status}“ – einen Arbeitsstand haben nur angenommene Anfragen.`);
  }
  mutateMockState((state) => {
    state.requestWork[`${found.customerKey}:${requestId}`] = work;
  });
  return { ...found, request: { ...found.request, work } };
}

// ---- Fehlermeldungen „Prijava greške“: Leos Seite im Beispielmodus ---------------------------

export interface MockIssueInfo {
  customerKey: MockCustomerKey;
  customerName: string;
  issue: PortalIssue;
}

/** Alle Fehlermeldungen aller Beispielkunden – für `npm run mock:issue` (Liste) und Tests. */
export function listMockIssues(): MockIssueInfo[] {
  const adapter = new MockAdapter();
  return (Object.keys(MOCK_CUSTOMERS) as MockCustomerKey[]).flatMap((customerKey) =>
    adapter
      .issuesOfCustomer(customerKey)
      .map((issue) => ({ customerKey, customerName: MOCK_CUSTOMERS[customerKey].customer.name, issue })),
  );
}

/** Stände, die Leo im Control Center setzt: u radu · riješeno · nije greška */
export type MockIssueTarget = Exclude<IssueStatus, "reported">;

export function isMockIssueTarget(value: unknown): value is MockIssueTarget {
  return value === "in_progress" || value === "resolved" || value === "rejected";
}

/**
 * Spielt Leos Seite: setzt den Stand einer Fehlermeldung (in Arbeit, behoben, kein Fehler) und
 * schreibt auf Wunsch eine kurze Antwort dazu – so, als hätte Leo das im Control Center getan
 * (Skript `scripts/mock-issue.ts`, Tests). Ohne Antwort verschwindet die bisherige.
 */
export function setMockIssueStatus(issueId: string, status: MockIssueTarget, reply = "", atMs = Date.now()): MockIssueInfo {
  if (!isMockIssueTarget(status)) throw new Error("Stand: in_progress, resolved oder rejected.");
  const found = listMockIssues().find((entry) => entry.issue.id === issueId);
  if (!found) throw new Error(`Fehlermeldung „${issueId}“ gibt es nicht.`);
  const text = reply.replace(/\r\n?/g, "\n").trim().slice(0, 2000);
  const updatedAt = iso(atMs);
  const change = { status, updatedAt, resolvedAt: status === "resolved" ? updatedAt : null, reply: text.length ? text : null };
  mutateMockState((state) => {
    const stateKey = `${found.customerKey}:${issueId}`;
    state.issueChanges[stateKey] = { ...change, reopened: state.issueChanges[stateKey]?.reopened };
  });
  return { ...found, issue: { ...found.issue, ...change } };
}

/** Kommentare des Kunden beim erneuten Öffnen („Još ne radi“) – so sieht sie ApexStack im Control Center. */
export function mockIssueReopenComments(issueId: string): Array<{ at: string; by: string; comment: string }> {
  const state = loadMockState();
  const key = Object.keys(state.issueChanges).find((name) => name.endsWith(`:${issueId}`));
  return key ? (state.issueChanges[key]?.reopened ?? []) : [];
}
