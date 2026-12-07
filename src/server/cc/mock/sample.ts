import type {
  AppReview,
  AppStoreState,
  FileCategory,
  IssueSeverity,
  IssueStatus,
  PortalCustomer,
  PortalFeatures,
  ProjectStage,
  ProjectType,
  RequestStatus,
  RequestWork,
} from "../types";

/**
 * Beispielkunden für die Entwicklung (APEX_CC_MOCK=1). Alles hier ist erfunden und neutral –
 * keine Angaben über echte Kunden oder über ApexStackStudio. Zeitangaben sind relativ zu „heute“
 * (Tage, UTC-Uhrzeit), damit die Beispiele nie veralten.
 *
 * Zwei Kunden mit bewusst verschiedenen Daten und Kennungen: Der Rechte-Test prüft, dass ein
 * Benutzer des einen nie etwas vom anderen sieht. Beim ersten Kunden sind alle Bereiche vorhanden
 * (auch die, die das Control Center noch nicht gebaut hat), beim zweiten nur ein Teil. Anfragen
 * („Dodaci“) und Fehlermeldungen („Prijava greške“) haben beide: der erste je eine in jedem
 * Stand, der zweite eine eigene.
 */

export type MockCustomerKey = "test" | "zweiter" | "dritter";

/** [Tage ab heute, Stunde UTC, Minute] */
export type Rel = readonly [days: number, hour: number, minute?: number];

export interface MockProject {
  id: string;
  name: string;
  /** „Name im Panel“ (Leo pflegt ihn im Control Center) */
  customerName?: string | null;
  type: ProjectType;
  domain: string | null;
  liveUrl: string | null;
  stage: ProjectStage;
  progressPercent: number | null;
  nextStep: { text: string; waitingFor: "customer" | "apexstack"; dueInDays: number | null } | null;
  updated: Rel;
}

export interface MockSite {
  projectId: string;
  name: string;
  domain: string;
  url: string;
  monitorId: string;
  latencyMs: number;
  /** ein kurzer Ausfall: Beginn und Dauer in Minuten */
  outage: { start: Rel; minutes: number } | null;
  /** Besucherzählung; null = nicht eingerichtet */
  analytics: { siteId: string; seed: number; visitsPerDay: number; pagesPerVisit: number } | null;
  speed: { performance: number; seo: number; measured: Rel } | null;
  domainExpiresInDays: number | null;
  sslValidInDays: number | null;
}

export interface MockApp {
  appId: string;
  projectId: string;
  name: string;
  platform: "ios" | "android";
  version: string | null;
  published: boolean;
  rating: number | null;
  ratingCount: number;
  storeUrl: string | null;
  seed: number;
  /** null = keine Download-Zahlen (Testphase) */
  downloadsPerDay: number | null;
  downloadsBeforeWindow: number | null;
  /** null = nicht messbar */
  activePerDay: number | null;
  /** ⏳ gemeinsamer Name für iOS und Android */
  group?: string | null;
  /** ⏳ Weg in den Store (Zeiten relativ zu heute) */
  store?: {
    state: AppStoreState;
    since: Rel | null;
    version: string | null;
    releaseAt: Rel | null;
    liveVersion: string | null;
    liveSince: Rel | null;
  };
  /** ⏳ neueste Bewertungen (date relativ) */
  reviews?: Array<Omit<AppReview, "date"> & { date: Rel }>;
}

export interface MockMetric {
  projectId: string;
  key: string;
  name: string;
  seed: number;
  perDay: number;
}

export interface MockInvoice {
  number: string;
  issuedInDays: number;
  dueInDays: number;
  status: "open" | "partially_paid" | "paid" | "overdue" | "cancelled";
  totalCents: number;
  paidCents: number;
  currency: string;
  project: string | null;
}

export interface MockOffer {
  number: string;
  dateInDays: number;
  validInDays: number | null;
  totalCents: number;
  currency: string;
  project: string | null;
  title: string | null;
  /** ⏳ Angebot zu einer Anfrage aus „Dodaci“ */
  requestId?: string;
  /** ⏳ Geschenk („Poklon“): totalCents ist 0, nie eine Rechnung; valueCents = regulärer Wert oder null */
  gift?: boolean;
  valueCents?: number | null;
  /** ⏳ Text zum Angebot: was gemacht wird und warum es so viel kostet (reiner Text, Zeilenumbrüche zählen) */
  description?: string;
  /**
   * ⏳ schon angenommen: wann und von wem. `invoiceNumber` = die Rechnung, die ApexStack danach
   * bestätigt hat; null = angenommen, die Rechnung steht noch aus.
   */
  accepted?: { at: Rel; by: string; invoiceNumber: string | null };
}

/**
 * ⏳ Gespräch zu einem Ticket (Fassung 12): feste Beispielnachricht (Störung oder Anfrage), älteste zuerst.
 */
export interface MockSeedTicketMessage {
  id: string;
  at: Rel;
  from: "customer" | "apexstack";
  authorName: string;
  text: string;
}

/**
 * ⏳ Anfrage aus „Dodaci“ (Zusätze und Änderungen). „accepted“ ergibt sich sonst aus dem angenommenen
 * Angebot; hier steht es nur, wenn ApexStack die Anfrage ohne Angebot kostenlos angenommen hat.
 */
export interface MockRequest {
  id: string;
  projectId: string;
  /** code = Katalog-Kennung des Panels, title = Titel in der Sprache des Kunden */
  items: Array<{ code: string; title: string }>;
  note: string | null;
  fileIds: string[];
  created: Rel;
  createdBy: string;
  status: RequestStatus;
  offerNumber: string | null;
  reply: string | null;
  /** Arbeitsstand, sobald die Anfrage angenommen ist (Vorgabe: „open“) */
  work?: RequestWork;
  /** Gespräch zu dieser Anfrage (Fassung 12), älteste zuerst */
  messages?: MockSeedTicketMessage[];
}

/** ⏳ Fehlermeldung aus „Prijava greške“ */
export interface MockIssue {
  id: string;
  projectId: string;
  title: string;
  description: string;
  where: string | null;
  severity: IssueSeverity;
  fileIds: string[];
  created: Rel;
  createdBy: string;
  status: IssueStatus;
  /** letzte Änderung des Stands (bei „reported“ = created) */
  updated: Rel;
  reply: string | null;
  /** Gespräch zu dieser Störung (Fassung 12), älteste zuerst */
  messages?: MockSeedTicketMessage[];
}

export interface MockApproval {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  previewUrl: string | null;
  fileIds: string[];
  requested: Rel;
}

export interface MockSeedFile {
  id: string;
  name: string;
  mime: string;
  kind: "pdf" | "svg";
  uploaded: Rel;
  uploadedBy: "customer" | "apexstack";
  uploaderName: string;
  projectId: string | null;
  category: FileCategory;
}

export interface MockSeedMessage {
  /** fortlaufende Zahl als Text – wie im Control Center (dort eine gemeinsame Zählung für alle Kunden) */
  id: string;
  sent: Rel;
  from: "customer" | "apexstack";
  authorName: string;
  text: string;
  fileIds: string[];
}

export interface MockMaintenance {
  project: string;
  title: string | null;
  start: Rel;
  minutes: number;
}

export interface MockCustomer {
  key: MockCustomerKey;
  customer: PortalCustomer;
  /** Vorgabe für `npm run mock:invite` */
  invite: { email: string; name: string | null };
  features: PortalFeatures;
  projects: MockProject[];
  sites: MockSite[];
  /** Überwachung der Technik im Hintergrund (kein Website-Eintrag, keine Besucher) */
  systemMonitors?: MockSite[];
  apps: MockApp[];
  metrics: MockMetric[];
  invoices: MockInvoice[];
  offers: MockOffer[];
  /** ⏳ Anfragen aus „Dodaci“ */
  requests: MockRequest[];
  /** ⏳ Fehlermeldungen aus „Prijava greške“ */
  issues: MockIssue[];
  approvals: MockApproval[];
  files: MockSeedFile[];
  chat: MockSeedMessage[];
  /** Kunden-Nachricht, bis zu der ApexStack gelesen hat */
  apexReadUpTo: string | null;
  maintenance: MockMaintenance[];
  /** Zahl der Monatsberichte (jüngster = Vormonat) */
  reportMonths: number;
}

const TEST_WEB = "a0000000-0000-4000-8000-000000000001";
const TEST_APP = "a0000000-0000-4000-8000-000000000002";
const TEST_DRV_IOS = "a0000000-0000-4000-8000-000000000003";
const TEST_DRV_AND = "a0000000-0000-4000-8000-000000000004";
const TEST_API = "a0000000-0000-4000-8000-000000000005";
const TEST_ADMIN = "a0000000-0000-4000-8000-000000000006";
const DRIVER_STEP = {
  text: "Objavljujemo aplikaciju za vozače čim i Android verzija prođe test.",
  waitingFor: "apexstack" as const,
  dueInDays: 3,
};
const ZWEI_WEB = "a0000000-0000-4000-8000-000000000021";

const TEST: MockCustomer = {
  key: "test",
  customer: { number: "K-9001", name: "Test d.o.o.", language: "me" },
  invite: { email: "direktor@test-doo.example", name: "Ana Test" },
  features: {
    websites: true,
    visitors: true,
    uptime: true,
    domains: true,
    apps: true,
    invoices: true,
    reports: true,
    chat: true,
    files: true,
    offers: true,
    approvals: true,
    activity: true,
    requests: true,
    issues: true,
    mail: true,
  },
  projects: [
    {
      id: TEST_WEB,
      name: "Web-sajt",
      type: "website",
      domain: "test-doo.example",
      liveUrl: "https://test-doo.example",
      stage: "live",
      progressPercent: 100,
      nextStep: {
        text: "Pregledaj nove tekstove za početnu stranicu i odobri ih.",
        waitingFor: "customer",
        dueInDays: 5,
      },
      updated: [-1, 9, 30],
    },
    {
      id: TEST_APP,
      name: "Mobilna aplikacija",
      type: "ios_app",
      domain: null,
      liveUrl: null,
      stage: "development",
      progressPercent: 80,
      nextStep: {
        text: "Testiramo verziju 1.0.2 prije objave u prodavnicama.",
        waitingFor: "apexstack",
        dueInDays: 9,
      },
      updated: [-2, 14, 10],
    },
    {
      id: TEST_DRV_IOS,
      name: "Aplikacija za vozače (iOS)",
      customerName: "Aplikacija za vozače",
      type: "ios_app",
      domain: null,
      liveUrl: null,
      stage: "development",
      progressPercent: 95,
      nextStep: DRIVER_STEP,
      updated: [-1, 15, 20],
    },
    {
      id: TEST_DRV_AND,
      name: "Aplikacija za vozače (Android)",
      customerName: "Aplikacija za vozače",
      type: "android_app",
      domain: null,
      liveUrl: null,
      stage: "development",
      progressPercent: 90,
      nextStep: DRIVER_STEP,
      updated: [-1, 18, 5],
    },
    {
      id: TEST_API,
      name: "Server za aplikacije",
      type: "api",
      domain: "api.test-doo.example",
      liveUrl: null,
      stage: "live",
      progressPercent: null,
      nextStep: null,
      updated: [-6, 10, 0],
    },
    {
      // interne App nur für den Inhaber (wird nie veröffentlicht) – Panel zeigt sie getrennt, ohne Store-Weg
      id: TEST_ADMIN,
      name: "Admin aplikacija (iOS)",
      type: "ios_app",
      domain: null,
      liveUrl: null,
      stage: "development",
      progressPercent: 60,
      nextStep: null,
      updated: [-3, 9, 0],
    },
  ],
  sites: [
    {
      projectId: TEST_WEB,
      name: "Web-sajt",
      domain: "test-doo.example",
      url: "https://test-doo.example/",
      monitorId: "b0000000-0000-4000-8000-000000000001",
      latencyMs: 182,
      outage: { start: [-9, 2, 14], minutes: 7 },
      analytics: { siteId: "50000000000040008000000000000001", seed: 11, visitsPerDay: 164, pagesPerVisit: 2.4 },
      speed: { performance: 91, seo: 100, measured: [-4, 5, 0] },
      domainExpiresInDays: 212,
      sslValidInDays: 61,
    },
  ],
  systemMonitors: [
    {
      projectId: TEST_API,
      name: "Server za aplikacije",
      domain: "api.test-doo.example",
      url: "https://api.test-doo.example/",
      monitorId: "b0000000-0000-4000-8000-000000000005",
      latencyMs: 96,
      outage: { start: [-3, 23, 40], minutes: 4 },
      analytics: null,
      speed: null,
      domainExpiresInDays: null,
      sslValidInDays: null,
    },
  ],
  apps: [
    {
      appId: "70000000-0000-4000-8000-000000000001",
      projectId: TEST_APP,
      name: "Test aplikacija",
      platform: "ios",
      version: "1.0.1",
      published: true,
      rating: 4.8,
      ratingCount: 12,
      storeUrl: "https://apps.apple.com/app/id0000000000",
      seed: 21,
      downloadsPerDay: 6,
      // wie im Control Center: Gesamtzahl seit Veröffentlichung unbekannt
      downloadsBeforeWindow: null,
      activePerDay: 38,
      store: { state: "in_review", since: [-1, 9, 40], version: "1.0.2", releaseAt: null, liveVersion: "1.0.1", liveSince: [-41, 10, 0] },
      reviews: [
        { rating: 5, title: "Konačno jednostavno", text: "Sve nađem za par sekundi. Preporuka!", date: [-2, 18, 12], version: "1.0.1", country: "MNE" },
        { rating: 4, title: null, text: "Odlična aplikacija, volio bih i tamni izgled.", date: [-9, 11, 30], version: "1.0.1", country: "SRB" },
        { rating: 5, title: "Super", text: null, date: [-17, 8, 5], version: "1.0.0", country: "DEU" },
      ],
    },
    {
      appId: "70000000-0000-4000-8000-000000000002",
      projectId: TEST_APP,
      name: "Test aplikacija",
      platform: "android",
      version: "1.0.2",
      published: false,
      rating: null,
      ratingCount: 0,
      storeUrl: null,
      seed: 22,
      downloadsPerDay: null,
      downloadsBeforeWindow: null,
      activePerDay: 9,
      store: { state: "testing", since: [-6, 12, 0], version: "1.0.2", releaseAt: null, liveVersion: null, liveSince: null },
    },
    {
      appId: "70000000-0000-4000-8000-000000000003",
      projectId: TEST_DRV_IOS,
      name: "Aplikacija za vozače",
      platform: "ios",
      version: "1.0",
      published: false,
      rating: null,
      ratingCount: 0,
      storeUrl: null,
      seed: 23,
      downloadsPerDay: null,
      downloadsBeforeWindow: null,
      activePerDay: null,
      group: "Aplikacija za vozače",
      store: { state: "approved", since: [-1, 15, 10], version: "1.0", releaseAt: [2, 8, 0], liveVersion: null, liveSince: null },
    },
    {
      appId: "70000000-0000-4000-8000-000000000004",
      projectId: TEST_DRV_AND,
      name: "Aplikacija za vozače",
      platform: "android",
      version: "1.0.0",
      published: false,
      rating: null,
      ratingCount: 0,
      storeUrl: null,
      seed: 24,
      downloadsPerDay: null,
      downloadsBeforeWindow: null,
      activePerDay: null,
      group: "Aplikacija za vozače",
      store: { state: "testing", since: [-1, 18, 0], version: "1.0.0", releaseAt: null, liveVersion: null, liveSince: null },
    },
  ],
  metrics: [{ projectId: TEST_APP, key: "orders", name: "Narudžbe", seed: 31, perDay: 23 }],
  invoices: [
    {
      number: "2026-0042",
      issuedInDays: -10,
      dueInDays: 4,
      status: "open",
      totalCents: 48_400,
      paidCents: 0,
      currency: "EUR",
      project: "Web-sajt",
    },
    {
      number: "2026-0031",
      issuedInDays: -45,
      dueInDays: -31,
      status: "paid",
      totalCents: 121_000,
      paidCents: 121_000,
      currency: "EUR",
      project: "Mobilna aplikacija",
    },
  ],
  offers: [
    {
      // Geschenk („Poklon“): kostet nichts, regulärer Wert 40 € – angenommen, eine Rechnung kommt nie
      number: "P-2026-0013",
      dateInDays: -4,
      validInDays: 10,
      totalCents: 0,
      currency: "EUR",
      project: "Web-sajt",
      title: "Logo u vektoru i ikonice sajta",
      requestId: "Z-1006",
      gift: true,
      valueCents: 4_000,
      accepted: { at: [-3, 9, 30], by: "Ana Test", invoiceNumber: null },
    },
    {
      number: "P-2026-0012",
      dateInDays: -3,
      validInDays: 11,
      totalCents: 96_800,
      currency: "EUR",
      project: "Mobilna aplikacija",
      title: "Proširenje aplikacije",
      requestId: "Z-1003",
      // ein langer Text: was gemacht wird und woraus sich der Preis ergibt
      description: [
        "Dodajemo listu omiljenih stavki u aplikaciju, da korisnici brže ponove narudžbu.",
        "Šta radimo:\n• dugme „Sačuvaj“ na svakoj stavci\n• novi ekran „Omiljeno“ sa ponovnim naručivanjem u jednom dodiru\n• čuvanje po nalogu, da lista ostane i na novom telefonu\n• izmjena početnog ekrana: prečica do omiljenih stavki",
        "Šta ulazi u cijenu: dizajn novih ekrana, izrada za iOS i Android, izmjena na serveru, testiranje na više telefona i objava nove verzije u obje prodavnice.",
        "Rok: oko dvije sedmice od prihvatanja ponude. Prije objave ti šaljemo probnu verziju da je pogledaš.",
      ].join("\n\n"),
    },
    {
      // angenommen, die Rechnung steht noch aus (ApexStack hat sie noch nicht bestätigt)
      number: "P-2026-0011",
      dateInDays: -3,
      validInDays: 11,
      totalCents: 14_900,
      currency: "EUR",
      project: "Web-sajt",
      title: "Podešavanje Google profila firme",
      requestId: "Z-1005",
      description: "Podešavamo profil firme na Google-u: radno vrijeme, kategorije, fotografije, opis i link ka sajtu.",
      accepted: { at: [-1, 11, 0], by: "Ana Test", invoiceNumber: null },
    },
    {
      // angenommen und von ApexStack bestätigt: Die Rechnung 2026-0042 gehört zu diesem Angebot
      number: "P-2026-0009",
      dateInDays: -14,
      validInDays: 0,
      totalCents: 48_400,
      currency: "EUR",
      project: "Web-sajt",
      title: "Dodatni jezik: engleski",
      requestId: "Z-1002",
      accepted: { at: [-10, 8, 15], by: "Ana Test", invoiceNumber: "2026-0042" },
    },
  ],
  // je ein Beispiel für jeden Stand: gesendet, Angebot liegt vor, angenommen (Rechnung steht noch aus),
  // angenommen (mit Rechnung), abgelehnt – dazu kostenlos: ein angenommenes Geschenk-Angebot und eine
  // Anfrage, die ApexStack ohne Angebot kostenlos angenommen hat
  requests: [
    {
      id: "Z-1006",
      projectId: TEST_WEB,
      items: [{ code: "logo-pack", title: "Logo u vektoru i ikonice sajta" }],
      note: "Treba nam logo u vektoru za štampu i ikonica sajta.",
      fileIds: [],
      created: [-6, 10, 30],
      createdBy: "Ana Test",
      status: "offered",
      offerNumber: "P-2026-0013",
      reply: null,
      work: "in_progress",
    },
    {
      id: "Z-1007",
      projectId: TEST_WEB,
      items: [{ code: "site-change", title: "Izmjena na sajtu" }],
      note: "Na stranici Kontakt treba novi broj telefona.",
      fileIds: [],
      created: [-7, 14, 0],
      createdBy: "Ana Test",
      status: "accepted",
      offerNumber: null,
      reply: "Sitnica – mijenjamo danas, bez naknade.",
      work: "done",
    },
    {
      id: "Z-1004",
      projectId: TEST_WEB,
      items: [{ code: "qr-menu", title: "QR jelovnik" }],
      note: "Želimo jelovnik na našem i na engleskom jeziku, oko 40 stavki. Logo je u prilogu.",
      fileIds: ["f0000000-0000-4000-8000-000000000002"],
      created: [-1, 16, 40],
      createdBy: "Ana Test",
      status: "sent",
      offerNumber: null,
      reply: null,
      messages: [
        {
          id: "7001",
          at: [-1, 17, 5],
          from: "apexstack",
          authorName: "ApexStack",
          text: "Hvala na zahtjevu! (automatski odgovor ApexStack asistenta) Da pripremimo ponudu: imaš li cijene uz svaku stavku i želiš li i QR naljepnicu za stolove? Tim ti javlja ponudu čim potvrdimo obim.",
        },
        {
          id: "7002",
          at: [0, 9, 20],
          from: "customer",
          authorName: "Ana Test",
          text: "Imam cijene u Excelu, pošaljem danas. QR naljepnice da, za 12 stolova.",
        },
      ],
    },
    {
      id: "Z-1003",
      projectId: TEST_APP,
      items: [{ code: "app-feature", title: "Nova funkcija u aplikaciji" }],
      note: "Korisnici da mogu da sačuvaju omiljene stavke i da ih brzo ponovo naruče.",
      fileIds: [],
      created: [-4, 11, 5],
      createdBy: "Ana Test",
      status: "offered",
      offerNumber: "P-2026-0012",
      reply: null,
    },
    {
      id: "Z-1005",
      projectId: TEST_WEB,
      items: [{ code: "google-profile", title: "Podešavanje Google profila firme" }],
      note: "Otvorili smo Google profil firme, treba ga podesiti.",
      fileIds: [],
      created: [-5, 9, 15],
      createdBy: "Ana Test",
      status: "offered",
      offerNumber: "P-2026-0011",
      reply: null,
      work: "in_progress",
    },
    {
      id: "Z-1002",
      projectId: TEST_WEB,
      items: [{ code: "extra-language", title: "Dodatni jezik" }],
      note: "Sajt i na engleskom jeziku.",
      fileIds: [],
      created: [-16, 9, 0],
      createdBy: "Ana Test",
      status: "offered",
      offerNumber: "P-2026-0009",
      reply: null,
      work: "done",
    },
    {
      id: "Z-1001",
      projectId: TEST_WEB,
      items: [{ code: "booking-embed", title: "Ugradnja sistema za rezervacije" }],
      note: "Već koristimo sistem za rezervacije i htjeli bismo da bude na sajtu.",
      fileIds: [],
      created: [-30, 12, 0],
      createdBy: "Ana Test",
      status: "declined",
      offerNumber: null,
      reply: "Sistem koji koristiš ne nudi ugradnju u sajt. Piši nam u porukama pa ćemo zajedno naći drugo rješenje.",
    },
  ],
  // je ein Beispiel für jeden Stand: gemeldet, in Arbeit, behoben, kein Fehler
  issues: [
    {
      id: "G-1004",
      projectId: TEST_WEB,
      title: "Kontakt forma ne šalje poruku",
      description: "Kad kliknem na „Pošalji“, ništa se ne desi. Trebalo bi da se pojavi poruka da je upit poslat.",
      where: "https://test-doo.example/kontakt",
      severity: "blocking",
      fileIds: [],
      created: [-1, 8, 20],
      createdBy: "Ana Test",
      status: "reported",
      updated: [-1, 8, 20],
      reply: null,
    },
    {
      id: "G-1003",
      projectId: TEST_APP,
      title: "Aplikacija se zatvara kad otvorim korpu",
      description: "Na telefonu se aplikacija sama zatvori kad otvorim korpu sa više od deset stavki. Trebalo bi da se korpa normalno otvori.",
      where: "Ekran „Korpa“",
      severity: "annoying",
      fileIds: [],
      created: [-3, 14, 5],
      createdBy: "Ana Test",
      status: "in_progress",
      updated: [-2, 9, 30],
      reply: "Našli smo uzrok i radimo na ispravci.",
      messages: [
        {
          id: "7010",
          at: [-3, 15, 0],
          from: "apexstack",
          authorName: "ApexStack",
          text: "Hvala na prijavi! (automatski odgovor ApexStack asistenta) Da ubrzamo: koji telefon i koja verzija aplikacije? I dešava li se baš uvijek preko deset stavki?",
        },
        {
          id: "7011",
          at: [-3, 16, 20],
          from: "customer",
          authorName: "Ana Test",
          text: "Samsung, najnovija verzija iz prodavnice. Da, svaki put kad ima više od deset stavki.",
        },
      ],
    },
    {
      id: "G-1002",
      projectId: TEST_WEB,
      title: "Galerija se sporo učitava",
      description: "Galerija na početnoj stranici se na telefonu učitava jako dugo. Trebalo bi da se slike pojave odmah.",
      where: "https://test-doo.example/",
      severity: "minor",
      fileIds: [],
      created: [-12, 10, 0],
      createdBy: "Ana Test",
      status: "resolved",
      updated: [-9, 16, 45],
      reply: "Smanjili smo slike u galeriji. Provjeri da li je sada u redu.",
    },
    {
      id: "G-1001",
      projectId: TEST_WEB,
      title: "Radno vrijeme na sajtu nije tačno",
      description: "Na sajtu piše da radimo do 22 h, a radimo do 23 h. Trebalo bi da piše 23 h.",
      where: null,
      severity: "minor",
      fileIds: [],
      created: [-20, 9, 0],
      createdBy: "Ana Test",
      status: "rejected",
      updated: [-19, 11, 0],
      reply: "Sajt prikazuje radno vrijeme iz teksta koji smo dobili. Pošalji nam novo u porukama i promijenićemo ga.",
    },
  ],
  approvals: [
    {
      id: "90000000-0000-4000-8000-000000000001",
      projectId: TEST_WEB,
      title: "Novi tekstovi za početnu stranicu",
      description: "Pogledaj nacrt i javi da li možemo da ga objavimo.",
      previewUrl: "https://pregled.test-doo.example/",
      fileIds: ["f0000000-0000-4000-8000-000000000001"],
      requested: [-1, 9, 10],
    },
  ],
  files: [
    {
      id: "f0000000-0000-4000-8000-000000000001",
      name: "tekstovi-v2.pdf",
      mime: "application/pdf",
      kind: "pdf",
      uploaded: [-1, 9, 5],
      uploadedBy: "apexstack",
      uploaderName: "Leo",
      projectId: TEST_WEB,
      category: "design",
    },
    {
      id: "f0000000-0000-4000-8000-000000000002",
      name: "logo.svg",
      mime: "image/svg+xml",
      kind: "svg",
      uploaded: [-12, 11, 40],
      uploadedBy: "customer",
      uploaderName: "Test d.o.o.",
      projectId: TEST_WEB,
      category: "material",
    },
  ],
  chat: [
    {
      id: "1001",
      sent: [-2, 10, 5],
      from: "customer",
      authorName: "Test d.o.o.",
      text: "Zdravo, kad mogu da vidim nove tekstove?",
      fileIds: [],
    },
    {
      id: "1002",
      sent: [-1, 9, 12],
      from: "apexstack",
      authorName: "Leo",
      text: "Zdravo! Tekstovi su spremni. Naći ćeš ih pod „Odobrenja“.",
      fileIds: [],
    },
  ],
  apexReadUpTo: "1001",
  maintenance: [
    { project: "Web-sajt", title: "Redovno održavanje", start: [6, 3, 0], minutes: 60 },
    { project: "Web-sajt", title: "Redovno održavanje", start: [-22, 3, 0], minutes: 40 },
  ],
  reportMonths: 1,
};

const ZWEITER: MockCustomer = {
  key: "zweiter",
  customer: { number: "K-9002", name: "Drugi Primjer d.o.o.", language: "de" },
  invite: { email: "buero@zweiter-test.example", name: "Marko Zweiter" },
  features: {
    websites: true,
    visitors: true,
    uptime: true,
    domains: true,
    apps: false,
    invoices: true,
    reports: false,
    chat: true,
    files: true,
    offers: false,
    approvals: false,
    activity: false,
    requests: true,
    issues: true,
    mail: false,
  },
  projects: [
    {
      id: ZWEI_WEB,
      name: "Website",
      type: "website",
      domain: "zweiter-test.example",
      liveUrl: null,
      stage: "development",
      progressPercent: 45,
      nextStep: {
        text: "Wir bauen gerade die Unterseiten. Sie müssen im Moment nichts tun.",
        waitingFor: "apexstack",
        dueInDays: null,
      },
      updated: [-3, 15, 45],
    },
  ],
  sites: [
    {
      projectId: ZWEI_WEB,
      name: "Website",
      domain: "zweiter-test.example",
      url: "https://zweiter-test.example/",
      monitorId: "b0000000-0000-4000-8000-000000000021",
      latencyMs: 241,
      outage: null,
      analytics: { siteId: "50000000000040008000000000000021", seed: 51, visitsPerDay: 37, pagesPerVisit: 1.8 },
      speed: null,
      domainExpiresInDays: 96,
      sslValidInDays: 18,
    },
  ],
  apps: [],
  metrics: [],
  invoices: [
    {
      number: "2026-0038",
      issuedInDays: -40,
      dueInDays: -26,
      status: "overdue",
      totalCents: 60_500,
      paidCents: 0,
      currency: "EUR",
      project: "Website",
    },
  ],
  offers: [],
  requests: [
    {
      id: "Z-2001",
      projectId: ZWEI_WEB,
      items: [{ code: "extra-page", title: "Zusätzliche Unterseite" }],
      note: "Wir hätten gern eine eigene Seite für unser Team.",
      fileIds: [],
      created: [-2, 10, 30],
      createdBy: "Marko Zweiter",
      status: "sent",
      offerNumber: null,
      reply: null,
    },
  ],
  issues: [
    {
      id: "G-2001",
      projectId: ZWEI_WEB,
      title: "Menü klappt am Handy nicht auf",
      description: "Auf dem Handy passiert nichts, wenn ich auf das Menü tippe. Es sollte sich die Liste der Seiten öffnen.",
      where: "https://zweiter-test.example/",
      severity: "annoying",
      fileIds: [],
      created: [-1, 12, 0],
      createdBy: "Marko Zweiter",
      status: "reported",
      updated: [-1, 12, 0],
      reply: null,
    },
  ],
  approvals: [],
  files: [
    {
      id: "f0000000-0000-4000-8000-000000000021",
      name: "zeitplan.pdf",
      mime: "application/pdf",
      kind: "pdf",
      uploaded: [-6, 8, 20],
      uploadedBy: "apexstack",
      uploaderName: "Leo",
      projectId: ZWEI_WEB,
      category: "document",
    },
  ],
  chat: [
    {
      id: "2001",
      sent: [-6, 8, 25],
      from: "apexstack",
      authorName: "Leo",
      text: "Guten Tag! Hier erreichen Sie uns bei allen Fragen zum Projekt.",
      fileIds: [],
    },
  ],
  apexReadUpTo: null,
  maintenance: [],
  reportMonths: 0,
};

const DRIT_HOTEL = "a0000000-0000-4000-8000-000000000031";
const DRIT_SHOP = "a0000000-0000-4000-8000-000000000032";
const DRIT_APP = "a0000000-0000-4000-8000-000000000033";

/**
 * Dritter Beispielkunde für die lesenden Bereiche: mehrere Websites (Umschalter „Website“), viele
 * Monatsberichte (Umschalter „Monat“), eine Domain, die bald abläuft (Ampel „Hinweis“), ein längerer
 * Ausfall, ein pausiertes Projekt, eine App ohne Bewertungen und ohne messbare Geräte, eine Kennzahl
 * mit unbekanntem Schlüssel, noch keine Rechnung. Sprache en.
 */
const DRITTER: MockCustomer = {
  key: "dritter",
  customer: { number: "K-9003", name: "Treći Primjer d.o.o.", language: "en" },
  invite: { email: "office@treci-primjer.example", name: "Jelena Treća" },
  features: {
    websites: true,
    visitors: true,
    uptime: true,
    domains: true,
    apps: true,
    invoices: false,
    reports: true,
    chat: true,
    files: true,
    offers: false,
    approvals: false,
    activity: true,
    requests: false,
    issues: false,
    mail: true,
  },
  projects: [
    {
      id: DRIT_HOTEL,
      name: "Hotel site",
      type: "website",
      domain: "treci-primjer.example",
      liveUrl: "https://treci-primjer.example",
      stage: "live",
      progressPercent: 100,
      nextStep: null,
      updated: [-5, 8, 0],
    },
    {
      id: DRIT_SHOP,
      name: "Online shop",
      type: "website",
      domain: "shop.treci-primjer.example",
      liveUrl: null,
      stage: "development",
      progressPercent: 60,
      nextStep: { text: "Send us the product photos for the first collection.", waitingFor: "customer", dueInDays: null },
      updated: [-1, 16, 20],
    },
    {
      id: DRIT_APP,
      name: "Guest app",
      type: "android_app",
      domain: null,
      liveUrl: null,
      stage: "paused",
      progressPercent: null,
      nextStep: null,
      updated: [-40, 9, 0],
    },
  ],
  sites: [
    {
      projectId: DRIT_HOTEL,
      name: "Hotel site",
      domain: "treci-primjer.example",
      url: "https://treci-primjer.example/",
      monitorId: "b0000000-0000-4000-8000-000000000031",
      latencyMs: 318,
      outage: { start: [-3, 10, 5], minutes: 26 },
      analytics: { siteId: "50000000000040008000000000000031", seed: 71, visitsPerDay: 420, pagesPerVisit: 3.1 },
      speed: { performance: 62, seo: 88, measured: [-2, 5, 0] },
      domainExpiresInDays: 9,
      sslValidInDays: 40,
    },
    {
      projectId: DRIT_SHOP,
      name: "Online shop",
      domain: "shop.treci-primjer.example",
      url: "https://shop.treci-primjer.example/",
      monitorId: "b0000000-0000-4000-8000-000000000032",
      latencyMs: 144,
      outage: null,
      analytics: { siteId: "50000000000040008000000000000032", seed: 72, visitsPerDay: 85, pagesPerVisit: 4.6 },
      speed: null,
      domainExpiresInDays: null,
      sslValidInDays: 71,
    },
  ],
  apps: [
    {
      appId: "70000000-0000-4000-8000-000000000031",
      projectId: DRIT_APP,
      name: "Guest app",
      platform: "android",
      version: null,
      published: true,
      rating: null,
      ratingCount: 0,
      storeUrl: null,
      seed: 81,
      downloadsPerDay: 3,
      downloadsBeforeWindow: null,
      activePerDay: null,
    },
  ],
  metrics: [
    { projectId: DRIT_HOTEL, key: "requests", name: "Requests", seed: 91, perDay: 14 },
    { projectId: DRIT_HOTEL, key: "table_bookings", name: "Table bookings", seed: 92, perDay: 31 },
  ],
  invoices: [],
  offers: [],
  requests: [],
  issues: [],
  approvals: [],
  files: [],
  chat: [],
  apexReadUpTo: null,
  maintenance: [
    { project: "Hotel site", title: null, start: [2, 1, 0], minutes: 90 },
    { project: "Online shop", title: "Server move", start: [12, 2, 30], minutes: 120 },
    { project: "Hotel site", title: "Monthly maintenance", start: [-18, 2, 0], minutes: 35 },
    { project: "Hotel site", title: "Monthly maintenance", start: [-48, 2, 0], minutes: 35 },
  ],
  reportMonths: 14,
};

export const MOCK_CUSTOMERS: Record<MockCustomerKey, MockCustomer> = { test: TEST, zweiter: ZWEITER, dritter: DRITTER };

export function isMockCustomerKey(value: unknown): value is MockCustomerKey {
  return value === "test" || value === "zweiter" || value === "dritter";
}

