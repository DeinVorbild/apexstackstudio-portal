import { z } from "zod";
import type {
  MailFolders,
  MailList,
  MailMessage,
  MailSent,
  PortalMailboxes,
  ChatMessage,
  InvitationInfo,
  InvitationRedeemed,
  PortalApps,
  PortalAppUsage,
  PortalChat,
  PortalChatUpdates,
  PortalFile,
  PortalFiles,
  PortalDomains,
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
} from "./types";

/**
 * Prüfung der Antworten des Control Centers (Adapter portalV1). Jede Antwort läuft durch ihr
 * Schema, bevor sie die Datenschicht verlässt:
 *
 * - unbekannte Felder werden verworfen (die Schnittstelle darf jederzeit Felder ergänzen),
 * - fehlt etwas Wesentliches oder hat es die falsche Form, gibt es `bad_response` statt einer
 *   halb gefüllten Seite.
 *
 * Die Annotation `z.ZodType<…>` bindet jedes Schema an den Typ aus ./types.ts – weichen beide
 * voneinander ab, schlägt die Typprüfung fehl.
 */

const lang = z.enum(["me", "en", "de"]);
const projectType = z
  .enum(["website", "ios_app", "android_app", "web_app", "api", "database", "software", "other"])
  .catch("other");
/** fehlender Schalter = Bereich aus */
const flag = z.boolean().catch(false);
const nullableString = z.string().nullable();
const nullableNumber = z.number().nullable();
const count = z.object({ name: z.string(), count: z.number() });

const customer = z.object({ number: z.string(), name: z.string(), language: lang });
const preferences = z.object({ emailNotifications: z.boolean(), language: lang });

export const preferencesSchema: z.ZodType<PortalPreferences> = preferences;

export const meSchema: z.ZodType<PortalMe> = z.object({
  customer,
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
  projects: z.array(z.object({ id: z.string(), name: z.string(), type: projectType, domain: nullableString })),
  features: z.object({
    websites: flag,
    visitors: flag,
    uptime: flag,
    domains: flag,
    apps: flag,
    invoices: flag,
    reports: flag,
    chat: flag,
    files: flag,
    offers: flag,
    approvals: flag,
    activity: flag,
    // ⏳ „Dodaci“ und „Prijava greške“ – das Control Center kennt die Schalter noch nicht: fehlt = aus
    requests: flag,
    issues: flag,
    // „E-pošta“ (3d) – fehlt bei einem älteren Control Center: aus
    mail: flag,
  }),
  preferences,
  key: z.object({ name: z.string(), expiresAt: nullableString }).catch({ name: "Kundenpanel", expiresAt: null }),
});

export const overviewSchema: z.ZodType<PortalOverview> = z.object({
  asOf: z.string(),
  status: z.enum(["ok", "warning", "down"]),
  websites: z.object({
    total: z.number(),
    up: z.number(),
    down: z.array(z.object({ name: z.string(), since: nullableString })),
  }),
  uptime30dPercent: nullableNumber,
  visitors: z
    .object({
      today: z.number(),
      last7Days: z.number(),
      previous7Days: z.number(),
      last30Days: z.number(),
      euExcluded: z.boolean(),
    })
    .nullable(),
  invoices: z
    .object({ openCount: z.number(), openCents: z.number(), overdueCount: z.number(), currency: z.string() })
    .nullable(),
  nextExpiry: z
    .object({ kind: z.enum(["domain", "ssl"]), name: z.string(), date: z.string(), days: z.number() })
    .nullable(),
  nextMaintenance: z.object({ project: z.string(), title: nullableString, startsAt: z.string() }).nullable(),
  chat: z.object({ unread: z.number() }).nullable().optional(),
  // ⏳ kommen erst mit Schritt 4
  offers: z.object({ openCount: z.number() }).nullable().optional(),
  approvals: z.object({ pendingCount: z.number() }).nullable().optional(),
  // ⏳ kommt mit den Anfragen („Dodaci“)
  requests: z.object({ openCount: z.number() }).nullable().optional(),
  // ⏳ kommt mit den Fehlermeldungen („Prijava greške“)
  issues: z.object({ openCount: z.number() }).nullable().optional(),
});

export const projectsSchema: z.ZodType<PortalProjects> = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      type: projectType,
      domain: nullableString,
      // „Name im Panel“ (Leo pflegt ihn); null = name anzeigen
      customerName: nullableString.optional().catch(null),
      internal: z.boolean().nullable().optional().catch(null),
      liveUrl: nullableString,
      stage: z.enum(["planning", "development", "live", "paused"]),
      progressPercent: nullableNumber,
      nextStep: z
        .object({ text: z.string(), waitingFor: z.enum(["customer", "apexstack"]), dueDate: nullableString })
        .nullable(),
      updatedAt: z.string(),
    }),
  ),
});

export const websitesSchema: z.ZodType<PortalWebsites> = z.object({
  items: z.array(
    z.object({
      projectId: z.string(),
      name: z.string(),
      domain: z.string(),
      url: nullableString,
      status: z.enum(["up", "down", "unknown"]),
      downSince: nullableString,
      uptime30dPercent: nullableNumber,
      avgLatencyMs: nullableNumber,
      visits7d: nullableNumber,
      speed: z.object({ performance: nullableNumber, seo: nullableNumber, measuredAt: z.string() }).nullable(),
    }),
  ),
});

export const uptimeSchema: z.ZodType<PortalUptime> = z.object({
  days: z.number(),
  monitors: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      url: z.string(),
      uptimePercent: nullableNumber,
      avgLatencyMs: nullableNumber,
      daily: z.array(z.object({ day: z.string(), uptimePercent: nullableNumber })),
      // ⏳
      projectId: nullableString.optional(),
      kind: z.enum(["website", "system"]).nullable().optional().catch(null),
    }),
  ),
  incidents: z.array(
    z.object({ monitor: z.string(), startedAt: z.string(), endedAt: nullableString, minutes: nullableNumber }),
  ),
});

export const visitorsSchema: z.ZodType<PortalVisitors> = z.object({
  days: z.number(),
  sites: z.array(
    z.object({
      siteId: z.string(),
      host: z.string(),
      projectId: nullableString,
      euExcluded: z.boolean(),
      totals: z.object({
        visits: z.number(),
        pageViews: z.number(),
        visitsPrev: z.number(),
        pageViewsPrev: z.number(),
      }),
      daily: z.array(z.object({ day: z.string(), visits: z.number(), pageViews: z.number() })),
    }),
  ),
});

export const visitorDetailSchema: z.ZodType<PortalVisitorDetail> = z.object({
  siteId: z.string(),
  host: z.string(),
  euExcluded: z.boolean(),
  period: z.object({ from: z.string(), to: z.string() }).nullable(),
  visits: z.number(),
  pageViews: z.number(),
  topPages: z.array(count),
  countries: z.array(count),
  referrers: z.array(count),
  devices: z.array(count),
  browsers: z.array(count),
  loadTimeMs: z.object({ p50: nullableNumber, p75: nullableNumber }),
  updatedAt: nullableString,
});

export const visitorsTodaySchema: z.ZodType<PortalVisitorsToday> = z.object({
  date: nullableString,
  until: nullableString,
  source: z.enum(["live", "stored"]),
  total: z.number(),
  totalBefore: z.number(),
  sites: z.array(
    z.object({
      siteId: z.string(),
      host: z.string(),
      visits: z.number(),
      pageViews: z.number(),
      visitsBefore: z.number(),
      euExcluded: z.boolean(),
    }),
  ),
});

export const domainsSchema: z.ZodType<PortalDomains> = z.object({
  items: z.array(
    z.object({ name: z.string(), expiresAt: nullableString, sslValidTo: nullableString, daysLeft: nullableNumber }),
  ),
});

const maintenanceBase = { project: z.string(), title: nullableString, startsAt: z.string(), endsAt: nullableString };
export const maintenanceSchema: z.ZodType<PortalMaintenance> = z.object({
  upcoming: z.array(z.object({ ...maintenanceBase, status: z.enum(["scheduled", "active"]) })),
  past: z.array(z.object({ ...maintenanceBase, status: z.enum(["completed", "failed"]) })),
});

export const appsSchema: z.ZodType<PortalApps> = z.object({
  items: z.array(
    z.object({
      appId: z.string(),
      projectId: nullableString,
      name: z.string(),
      platform: z.enum(["ios", "android"]),
      version: nullableString,
      published: z.boolean(),
      rating: nullableNumber,
      ratingCount: z.number(),
      storeUrl: nullableString,
      // ⏳ kommen mit Schritt 5
      downloads: z
        .object({ last30Days: z.number(), previous30Days: z.number(), total: nullableNumber })
        .nullable()
        .optional(),
      activeDevices: z.object({ last7Days: z.number(), last30Days: z.number() }).nullable().optional(),
      // ⏳ Store-Weg, Gruppe, Bewertungen
      group: nullableString.optional(),
      distribution: z.enum(["store", "internal"]).nullable().optional().catch(null),
      store: z
        .object({
          state: z.enum(["development", "testing", "in_review", "approved", "rejected", "live", "removed"]),
          since: nullableString,
          version: nullableString,
          releaseAt: nullableString,
          liveVersion: nullableString,
          liveSince: nullableString,
        })
        .nullable()
        .optional()
        .catch(null),
      latestReviews: z
        .array(
          z.object({
            rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
            title: nullableString,
            text: nullableString,
            date: z.string(),
            version: nullableString,
            country: nullableString,
          }),
        )
        .max(10)
        .optional()
        .catch(undefined),
    }),
  ),
});

export const appUsageSchema: z.ZodType<PortalAppUsage> = z.object({
  days: z.number(),
  apps: z.array(
    z.object({
      appId: z.string(),
      name: z.string(),
      platform: z.enum(["ios", "android"]),
      // ältester Tag zuerst; activeDevices liefert das Control Center vorerst als null
      daily: z.array(z.object({ day: z.string(), downloads: nullableNumber, activeDevices: nullableNumber.optional().transform((v) => v ?? null) })),
    }),
  ),
});

export const invoicesSchema: z.ZodType<PortalInvoices> = z.object({
  items: z.array(
    z.object({
      number: z.string(),
      issueDate: z.string(),
      dueDate: z.string(),
      status: z.enum(["open", "partially_paid", "paid", "overdue", "cancelled"]),
      totalCents: z.number(),
      paidCents: z.number(),
      currency: z.string(),
      project: nullableString,
    }),
  ),
});

// Angebote (Vorgabe Abschnitt 6): GET /offers, POST /offers/:number/accept
const offer = z.object({
  number: z.string().min(1),
  date: z.string(),
  validUntil: nullableString,
  status: z.enum(["sent", "accepted", "declined", "expired"]),
  totalCents: z.number(),
  currency: z.string(),
  project: nullableString,
  title: nullableString,
  acceptedAt: nullableString,
  acceptedBy: nullableString,
  // kommen mit den Anfragen („Dodaci“); fehlen sie, gilt null
  requestId: nullableString.default(null),
  invoiceNumber: nullableString.default(null),
  // Geschenk („Poklon“); fehlen die Felder, ist es ein gewöhnliches Angebot
  gift: z.boolean().default(false),
  valueCents: z.number().nullable().default(null),
  // Text zum Angebot (was gemacht wird, Begründung des Preises); fehlt er, gilt null
  description: nullableString.default(null),
});
export const offerSchema: z.ZodType<PortalOffer> = offer;
export const offersSchema: z.ZodType<PortalOffers> = z.object({ items: z.array(offer) });

export const reportsSchema: z.ZodType<PortalReports> = z.object({ months: z.array(z.string()) });

/** Aufbau des Berichts ist noch nicht beschrieben – nur `customer` ist zugesagt. */
export const reportSchema: z.ZodType<PortalReport> = z.looseObject({ customer });

export const invitationInfoSchema: z.ZodType<InvitationInfo> = z.object({
  customer: z.object({ name: z.string(), language: lang }),
  email: z.string().min(3),
  name: nullableString,
  allowEmailChange: z.boolean().catch(false),
  expiresAt: z.string(),
});

export const invitationRedeemedSchema: z.ZodType<InvitationRedeemed> = z.object({
  userId: z.string().min(1),
  key: z.string().regex(/^cpk_\S{8,}$/),
  customer,
});

// ---- Chat und Dateien ------------------------------------------------------------------------

const chatMessage = z.object({
  id: z.string().regex(/^\d{1,20}$/),
  at: z.string(),
  from: z.enum(["customer", "apexstack"]),
  authorName: z.string(),
  text: z.string(),
  attachments: z
    .array(z.object({ fileId: z.string(), name: z.string(), sizeBytes: z.number(), mime: z.string() }))
    .catch([]),
});
export const chatMessageSchema: z.ZodType<ChatMessage> = chatMessage;
export const chatSchema: z.ZodType<PortalChat> = z.object({ items: z.array(chatMessage), hasMore: z.boolean() });
export const chatUpdatesSchema: z.ZodType<PortalChatUpdates> = z.object({
  items: z.array(chatMessage),
  unread: z.number(),
  readUpTo: nullableString,
});

const file = z.object({
  id: z.string().min(1),
  name: z.string(),
  sizeBytes: z.number(),
  mime: z.string(),
  uploadedAt: z.string(),
  uploadedBy: z.enum(["customer", "apexstack"]),
  uploaderName: z.string(),
  projectId: nullableString,
  category: z.enum(["material", "design", "document", "other"]).catch("other"),
});
export const fileSchema: z.ZodType<PortalFile> = file;
export const filesSchema: z.ZodType<PortalFiles> = z.object({ items: z.array(file) });

// ---- Gespräch zum Ticket (Fassung 12) --------------------------------------------------------
// Robust gegen den echten Server: unbekannte from-Werte werden als „apexstack“ gelesen,
// eine fehlende oder kaputte Liste wird zu [].
const ticketMessage = z.object({
  id: z.string(),
  at: z.string(),
  from: z.enum(["customer", "apexstack"]).catch("apexstack"),
  authorName: z.string().catch("ApexStack"),
  text: z.string(),
});
const ticketMessages = z.array(ticketMessage).catch([]);

// ---- Anfragen „Dodaci“ (⏳ Vorgabe Abschnitt 14) ----------------------------------------------

const request = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  ref: nullableString.default(null),
  projectId: z.string(),
  project: z.string(),
  items: z.array(z.object({ code: z.string(), title: z.string() })),
  note: nullableString.default(null),
  files: z.array(z.object({ fileId: z.string(), name: z.string() })).catch([]),
  status: z.enum(["sent", "offered", "accepted", "declined", "closed"]),
  createdAt: z.string(),
  createdBy: z.string(),
  offerNumber: nullableString.default(null),
  invoiceNumber: nullableString.default(null),
  gift: z.boolean().default(false),
  reply: nullableString.default(null),
  // Arbeitsstand: fehlt er oder kommt ein Wert, den das Panel nicht kennt, zeigt es nur „angenommen“
  work: z.enum(["open", "in_progress", "done"]).nullable().catch(null),
  messages: ticketMessages.default([]),
  canMessage: z.boolean().catch(false),
});
export const requestSchema: z.ZodType<PortalRequest> = request;
export const requestsSchema: z.ZodType<PortalRequests> = z.object({ items: z.array(request) });

// ---- Fehlermeldungen „Prijava greške“ (⏳ Vorgabe Abschnitt 15) -------------------------------

const issue = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  projectId: z.string(),
  project: z.string(),
  title: z.string(),
  description: z.string(),
  where: nullableString.default(null),
  severity: z.enum(["blocking", "annoying", "minor"]),
  files: z.array(z.object({ fileId: z.string(), name: z.string() })).catch([]),
  status: z.enum(["reported", "in_progress", "resolved", "rejected"]),
  createdAt: z.string(),
  createdBy: z.string(),
  updatedAt: z.string(),
  resolvedAt: nullableString.default(null),
  reply: nullableString.default(null),
  messages: ticketMessages.default([]),
  canMessage: z.boolean().catch(false),
});
export const issueSchema: z.ZodType<PortalIssue> = issue;
export const issuesSchema: z.ZodType<PortalIssues> = z.object({ items: z.array(issue) });

// ---- E-pošta (Schnittstelle 3d) ---------------------------------------------------------------

const MAIL_ID = /^[A-Za-z0-9_-]{1,64}$/;
const mailAddress = z.object({ name: nullableString.catch(null), address: z.string().max(320) });
const specialUse = z.enum(["inbox", "sent", "drafts", "trash", "junk", "archive", "flagged"]).nullable().catch(null);

export const mailboxesSchema: z.ZodType<PortalMailboxes> = z.object({
  items: z.array(
    z.object({
      id: z.string().regex(MAIL_ID),
      address: z.string().max(320),
      displayName: nullableString.catch(null),
      status: z.enum(["ok", "error", "unknown"]).catch("unknown"),
    }),
  ),
});

export const mailFoldersSchema: z.ZodType<MailFolders> = z.object({
  items: z.array(
    z.object({
      path: z.string().min(1).max(500),
      name: z.string().max(500),
      specialUse,
      total: z.number().int().nonnegative().catch(0),
      unseen: z.number().int().nonnegative().catch(0),
    }),
  ),
});

export const mailListSchema: z.ZodType<MailList> = z.object({
  folder: z.string(),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  items: z.array(
    z.object({
      uid: z.number().int().positive(),
      subject: z.string().catch(""),
      from: mailAddress.nullable().catch(null),
      to: z.array(mailAddress).catch([]),
      date: nullableString.catch(null),
      seen: z.boolean().catch(true),
      flagged: z.boolean().catch(false),
      hasAttachments: z.boolean().catch(false),
      preview: z.string().catch(""),
      sizeBytes: z.number().nonnegative().catch(0),
    }),
  ),
});

export const mailMessageSchema: z.ZodType<MailMessage> = z.object({
  uid: z.number().int().positive(),
  folder: z.string(),
  subject: z.string().catch(""),
  from: mailAddress.nullable().catch(null),
  to: z.array(mailAddress).catch([]),
  cc: z.array(mailAddress).catch([]),
  replyTo: z.array(mailAddress).catch([]),
  date: nullableString.catch(null),
  messageId: nullableString.catch(null),
  seen: z.boolean().catch(true),
  flagged: z.boolean().catch(false),
  html: nullableString.catch(null),
  text: nullableString.catch(null),
  hasRemoteImages: z.boolean().catch(false),
  attachments: z
    .array(
      z.object({
        id: z.string().regex(/^\d{1,4}$/),
        filename: z.string().max(255),
        contentType: z.string().max(200),
        sizeBytes: z.number().nonnegative(),
        inline: z.boolean().catch(false),
      }),
    )
    .catch([]),
});

export const mailSentSchema: z.ZodType<MailSent> = z.object({
  sent: z.literal(true),
  savedToSent: z.boolean().catch(false),
});
