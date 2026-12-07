import "server-only";
import { CcError } from "../errors";
import type {
  BinaryFile,
  MailAddress,
  MailFolder,
  MailFolders,
  MailList,
  MailListItem,
  MailListQuery,
  MailMessage,
  MailSendInput,
  MailSent,
  MailSpecialUse,
  PortalMailboxes,
} from "../types";
import type { MockCustomerKey } from "./sample";
import { samplePdf } from "./pdf";
import { DAY_MS } from "./time";

/**
 * E-pošta im Beispielmodus: Postfächer und Nachrichten nur im Arbeitsspeicher des Servers (ein Neustart
 * setzt sie zurück). Verhält sich wie die Schnittstelle 3d des Control Centers: neueste zuerst, Öffnen
 * markiert als gelesen, Löschen verschiebt in den Papierkorb, Senden legt eine Kopie in „Poslato“ ab.
 *
 * Das HTML hier ist schon so „bereinigt“, wie es das Control Center liefert. Externe Bilder bleiben
 * gesperrt, bis der Kunde sie zulässt (`remoteImages`).
 */

interface StoredAttachment {
  filename: string;
  contentType: string;
  data: Uint8Array;
}

interface StoredMessage {
  uid: number;
  subject: string;
  from: MailAddress | null;
  to: MailAddress[];
  cc: MailAddress[];
  date: number;
  seen: boolean;
  flagged: boolean;
  html: string | null;
  text: string;
  attachments: StoredAttachment[];
  messageId: string;
}

interface StoredFolder {
  path: string;
  name: string;
  specialUse: MailSpecialUse | null;
  messages: StoredMessage[];
}

interface StoredMailbox {
  id: string;
  address: string;
  displayName: string | null;
  status: "ok" | "error" | "unknown";
  folders: StoredFolder[];
  nextUid: number;
}

const store = globalThis as typeof globalThis & { __apexMockMail?: Map<MockCustomerKey, StoredMailbox[]> };

const REMOTE_IMAGE = '<img src="https://newsletter.example/banner.png" alt="Banner" width="560" style="max-width:100%">';

function seedMailboxes(customer: MockCustomerKey, now: number): StoredMailbox[] {
  const hours = (h: number) => now - h * 60 * 60 * 1000;
  const days = (d: number, hour = 10) => now - d * DAY_MS + (hour - 12) * 60 * 60 * 1000;
  let uid = 1;
  const msg = (m: Omit<StoredMessage, "uid" | "messageId" | "cc"> & { cc?: MailAddress[] }): StoredMessage => {
    const id = uid++;
    return { cc: [], ...m, uid: id, messageId: `<mock-${customer}-${id}@mail.example>` };
  };
  const folders = (address: string, name: string, inbox: StoredMessage[], sent: StoredMessage[], trash: StoredMessage[], junk: StoredMessage[]): StoredFolder[] => ([
    { path: "INBOX", name: "INBOX", specialUse: "inbox", messages: inbox },
    { path: "INBOX.Sent", name: "Sent", specialUse: "sent", messages: sent },
    { path: "INBOX.Drafts", name: "Drafts", specialUse: "drafts", messages: [] },
    { path: "INBOX.Trash", name: "Trash", specialUse: "trash", messages: trash },
    { path: "INBOX.Spam", name: "Spam", specialUse: "junk", messages: junk },
    { path: "INBOX.Ponude", name: "Ponude", specialUse: null, messages: [] },
  ] as StoredFolder[]).map((f) => ({ ...f, messages: f.messages.map((m) => ({ ...m, to: m.to.length ? m.to : [{ name, address }] })) }));

  if (customer === "zweiter") return [];

  if (customer === "dritter") {
    const address = "office@treci-primjer.example";
    const name = "Treći Primjer";
    const box: StoredMailbox = {
      id: "b0000000-0000-4000-8000-000000000031",
      address,
      displayName: name,
      status: "ok",
      nextUid: 0,
      folders: folders(
        address,
        name,
        [
          msg({
            subject: "Order #1043 – shipping question",
            from: { name: "Mark Ellis", address: "mark.ellis@example.com" },
            to: [],
            date: hours(2),
            seen: false,
            flagged: false,
            html: "<p>Hello,</p><p>could you ship order #1043 to Kotor instead of Budva? The rest stays the same.</p><p>Thanks,<br>Mark</p>",
            text: "Hello,\n\ncould you ship order #1043 to Kotor instead of Budva? The rest stays the same.\n\nThanks,\nMark",
            attachments: [],
          }),
          msg({
            subject: "Invoice March",
            from: { name: "Accounting", address: "billing@supplier.example" },
            to: [],
            date: days(3),
            seen: true,
            flagged: false,
            html: null,
            text: "Dear customer,\n\nplease find the invoice for March attached.\n\nKind regards",
            attachments: [{ filename: "invoice-march.pdf", contentType: "application/pdf", data: samplePdf(["Invoice March", "Supplier Ltd."]) }],
          }),
        ],
        [],
        [],
        [],
      ),
    };
    box.nextUid = uid;
    return [box];
  }

  // Beispielkunde „test“: zwei Postfächer
  const address = "info@test-doo.example";
  const name = "Test d.o.o.";
  const info: StoredMailbox = {
    id: "b0000000-0000-4000-8000-000000000011",
    address,
    displayName: name,
    status: "ok",
    nextUid: 0,
    folders: folders(
      address,
      name,
      [
        msg({
          subject: "Upit za rezervaciju – 14. jun, 6 osoba",
          from: { name: "Ana Kovačević", address: "ana.kovacevic@gmail.example" },
          to: [],
          date: hours(1),
          seen: false,
          flagged: false,
          html:
            "<p>Poštovani,</p><p>da li imate slobodan sto za <strong>6 osoba</strong> u subotu, 14. juna, oko 20 h? Ako je moguće, na terasi.</p><p>Hvala unaprijed,<br>Ana Kovačević<br>+382 67 000 000</p>",
          text: "Poštovani,\n\nda li imate slobodan sto za 6 osoba u subotu, 14. juna, oko 20 h? Ako je moguće, na terasi.\n\nHvala unaprijed,\nAna Kovačević",
          attachments: [],
        }),
        msg({
          subject: "Ponuda za vino – nova sezona",
          from: { name: "Vinarija Crnogorska", address: "prodaja@vinarija.example" },
          to: [],
          date: hours(5),
          seen: false,
          flagged: true,
          html:
            "<p>Dragi partneri,</p><p>u prilogu je naša ponuda za novu sezonu. Za narudžbe do kraja mjeseca odobravamo <strong>8 % popusta</strong>.</p><table style=\"border-collapse:collapse\"><tr><td style=\"padding:4px 12px;border:1px solid #ddd\">Vranac 0,75 l</td><td style=\"padding:4px 12px;border:1px solid #ddd\">7,40 €</td></tr><tr><td style=\"padding:4px 12px;border:1px solid #ddd\">Krstač 0,75 l</td><td style=\"padding:4px 12px;border:1px solid #ddd\">6,90 €</td></tr></table><p>Srdačan pozdrav,<br>Marko</p>",
          text: "Dragi partneri,\n\nu prilogu je naša ponuda za novu sezonu.",
          attachments: [{ filename: "ponuda-2027.pdf", contentType: "application/pdf", data: samplePdf(["Ponuda 2027", "Vinarija Crnogorska"]) }],
        }),
        msg({
          subject: "Vaš newsletter: ljetna akcija",
          from: { name: "Turistička organizacija", address: "news@to-budva.example" },
          to: [],
          date: days(1, 9),
          seen: true,
          flagged: false,
          html: `${REMOTE_IMAGE}<h2 style="font-family:Georgia,serif">Ljeto u Budvi</h2><p>Pripremili smo kalendar događaja za jul i avgust. <a href="https://to-budva.example/kalendar" target="_blank" rel="noopener noreferrer nofollow">Pogledaj kalendar</a>.</p>`,
          text: "Ljeto u Budvi\n\nPripremili smo kalendar događaja za jul i avgust.",
          attachments: [],
        }),
        msg({
          subject: "Re: Račun br. 2026-114",
          from: { name: "Knjigovodstvo Perović", address: "office@perovic.example" },
          to: [],
          cc: [{ name: null, address: "direktor@test-doo.example" }],
          date: days(2, 14),
          seen: true,
          flagged: false,
          html: null,
          text: "Zdravo,\n\nračun smo primili i proknjižili. Molim vas da nam do petka pošaljete i izvod za novembar.\n\nPozdrav,\nJelena",
          attachments: [],
        }),
        msg({
          subject: "Fotografije sa proslave",
          from: { name: "Ivan Radović", address: "ivan.radovic@outlook.example" },
          to: [],
          date: days(4, 18),
          seen: true,
          flagged: false,
          html: "<p>Evo nekoliko fotografija sa subote. Sve je bilo odlično, hvala još jednom!</p><p>Ivan</p>",
          text: "Evo nekoliko fotografija sa subote. Sve je bilo odlično, hvala još jednom!\n\nIvan",
          attachments: [
            { filename: "proslava-1.pdf", contentType: "application/pdf", data: samplePdf(["Fotografija 1"]) },
            { filename: "proslava-2.pdf", contentType: "application/pdf", data: samplePdf(["Fotografija 2"]) },
          ],
        }),
        msg({
          subject: "Potvrda isporuke – narudžba 5521",
          from: { name: "Veleprodaja Jadran", address: "noreply@dostava.example" },
          to: [],
          date: days(6, 7),
          seen: true,
          flagged: false,
          html: "<p>Vaša narudžba <strong>5521</strong> biće isporučena sjutra između 8 i 10 h.</p>",
          text: "Vaša narudžba 5521 biće isporučena sjutra između 8 i 10 h.",
          attachments: [],
        }),
        msg({
          subject: "Recenzija na Google-u",
          from: { name: "Petra Novak", address: "petra.novak@example.com" },
          to: [],
          date: days(9, 21),
          seen: true,
          flagged: false,
          html: null,
          text: "Dobro veče,\n\nostavila sam vam recenziju – riba je bila fantastična. Vidimo se opet na ljeto!\n\nPetra",
          attachments: [],
        }),
      ],
      [
        msg({
          subject: "Re: Upit za grupu od 20 osoba",
          from: { name, address },
          to: [{ name: "Turistička agencija Adria", address: "booking@adria.example" }],
          date: days(3, 11),
          seen: true,
          flagged: false,
          html: null,
          text: "Poštovani,\n\nza grupu od 20 osoba možemo ponuditi meni po 25 € po osobi. Šaljem detalje u prilogu.\n\nSrdačno,\nTest d.o.o.",
          attachments: [],
        }),
      ],
      [
        msg({
          subject: "Stara ponuda (obrisano)",
          from: { name: "Dobavljač", address: "info@dobavljac.example" },
          to: [],
          date: days(20),
          seen: true,
          flagged: false,
          html: null,
          text: "Ova poruka je u korpi.",
          attachments: [],
        }),
      ],
      [
        msg({
          subject: "Osvojili ste nagradu!!!",
          from: { name: "Prize Center", address: "win@spam.example" },
          to: [],
          date: days(1, 3),
          seen: false,
          flagged: false,
          html: null,
          text: "Kliknite ovdje da preuzmete nagradu.",
          attachments: [],
        }),
      ],
    ),
  };
  info.nextUid = uid;

  const directorAddress = "direktor@test-doo.example";
  uid = 1;
  const director: StoredMailbox = {
    id: "b0000000-0000-4000-8000-000000000012",
    address: directorAddress,
    displayName: "Ana Test",
    status: "ok",
    nextUid: 0,
    folders: folders(
      directorAddress,
      "Ana Test",
      [
        msg({
          subject: "Sastanak u ponedjeljak",
          from: { name: "Leo", address: "leo@apexstackstudio.example" },
          to: [],
          date: hours(26),
          seen: true,
          flagged: false,
          html: null,
          text: "Zdravo Ana,\n\nodgovara li ti ponedjeljak u 10 h za pregled nove stranice?\n\nLeo",
          attachments: [],
        }),
      ],
      [],
      [],
      [],
    ),
  };
  director.nextUid = uid;
  return [info, director];
}

function boxes(customer: MockCustomerKey): StoredMailbox[] {
  const all = (store.__apexMockMail ??= new Map());
  let list = all.get(customer);
  if (!list) {
    list = seedMailboxes(customer, Date.now());
    all.set(customer, list);
  }
  return list;
}

/** Nur für Tests: alle Beispiel-Postfächer neu anlegen. */
export function resetMockMail(): void {
  store.__apexMockMail = undefined;
}

function find(customer: MockCustomerKey, mailboxId: string, down: boolean): StoredMailbox {
  const box = boxes(customer).find((b) => b.id === mailboxId);
  if (!box) throw new CcError("not_found", { status: 404, detail: "mailbox" });
  if (down) throw new CcError("mail_unavailable", { status: 502, detail: "mail_unavailable" });
  return box;
}

function folderOf(box: StoredMailbox, path: string): StoredFolder {
  const folder = box.folders.find((f) => f.path === path);
  if (!folder) throw new CcError("not_found", { status: 404, detail: "folder" });
  return folder;
}

function preview(m: StoredMessage): string {
  return m.text.replace(/\s+/g, " ").trim().slice(0, 200);
}

function listItem(m: StoredMessage): MailListItem {
  return {
    uid: m.uid,
    subject: m.subject,
    from: m.from,
    to: m.to,
    date: new Date(m.date).toISOString(),
    seen: m.seen,
    flagged: m.flagged,
    hasAttachments: m.attachments.length > 0,
    preview: preview(m),
    sizeBytes: m.text.length + (m.html?.length ?? 0) + m.attachments.reduce((n, a) => n + a.data.byteLength, 0),
  };
}

export class MockMail {
  constructor(
    private readonly customer: MockCustomerKey,
    /** Fall „mail_down“: Mailserver nicht erreichbar */
    private readonly down: boolean,
  ) {}

  mailboxes(): PortalMailboxes {
    return {
      items: boxes(this.customer).map((b) => ({ id: b.id, address: b.address, displayName: b.displayName, status: this.down ? "error" : b.status })),
    };
  }

  folders(mailboxId: string): MailFolders {
    const box = find(this.customer, mailboxId, this.down);
    const items: MailFolder[] = box.folders.map((f) => ({
      path: f.path,
      name: f.name,
      specialUse: f.specialUse,
      total: f.messages.length,
      unseen: f.messages.filter((m) => !m.seen).length,
    }));
    return { items };
  }

  list(mailboxId: string, query: MailListQuery): MailList {
    const folder = folderOf(find(this.customer, mailboxId, this.down), query.folder);
    const pageSize = Math.min(100, Math.max(10, query.pageSize ?? 50));
    const page = Math.max(1, query.page ?? 1);
    const needle = query.search?.trim().toLowerCase();
    const matching = folder.messages
      .filter(
        (m) =>
          !needle ||
          [m.subject, m.text, m.from?.name ?? "", m.from?.address ?? "", ...m.to.map((t) => t.address)].some((v) => v.toLowerCase().includes(needle)),
      )
      .sort((a, b) => b.date - a.date || b.uid - a.uid);
    return {
      folder: folder.path,
      total: matching.length,
      page,
      pageSize,
      items: matching.slice((page - 1) * pageSize, page * pageSize).map(listItem),
    };
  }

  message(mailboxId: string, path: string, uid: number, remoteImages: boolean): MailMessage {
    const folder = folderOf(find(this.customer, mailboxId, this.down), path);
    const m = folder.messages.find((x) => x.uid === uid);
    if (!m) throw new CcError("not_found", { status: 404, detail: "message" });
    m.seen = true;
    const hasRemote = m.html?.includes('src="https://') ?? false;
    const html = m.html && hasRemote && !remoteImages ? m.html.replace(/<img [^>]*src="https:[^>]*>/g, "") : m.html;
    return {
      uid: m.uid,
      folder: folder.path,
      subject: m.subject,
      from: m.from,
      to: m.to,
      cc: m.cc,
      replyTo: [],
      date: new Date(m.date).toISOString(),
      messageId: m.messageId,
      seen: true,
      flagged: m.flagged,
      html,
      text: m.text,
      hasRemoteImages: hasRemote,
      attachments: m.attachments.map((a, i) => ({ id: String(i), filename: a.filename, contentType: a.contentType, sizeBytes: a.data.byteLength, inline: false })),
    };
  }

  attachment(mailboxId: string, path: string, uid: number, attachmentId: string): BinaryFile {
    const folder = folderOf(find(this.customer, mailboxId, this.down), path);
    const m = folder.messages.find((x) => x.uid === uid);
    const a = m?.attachments[Number(attachmentId)];
    if (!a || !/^\d{1,4}$/.test(attachmentId)) throw new CcError("not_found", { status: 404, detail: "attachment" });
    // wie das Control Center: immer als Datenstrom – den Typ bestimmt das Panel aus der Endung
    return { name: a.filename, mime: "application/octet-stream", data: a.data };
  }

  flags(mailboxId: string, path: string, uids: number[], flags: { seen?: boolean; flagged?: boolean }): void {
    const folder = folderOf(find(this.customer, mailboxId, this.down), path);
    for (const m of folder.messages) {
      if (!uids.includes(m.uid)) continue;
      if (flags.seen !== undefined) m.seen = flags.seen;
      if (flags.flagged !== undefined) m.flagged = flags.flagged;
    }
  }

  move(mailboxId: string, path: string, uids: number[], to: string): void {
    const box = find(this.customer, mailboxId, this.down);
    const from = folderOf(box, path);
    const target = to === "trash" ? box.folders.find((f) => f.specialUse === "trash") : box.folders.find((f) => f.path === to);
    if (!target) throw new CcError("not_found", { status: 404, detail: "target" });
    if (target === from) return;
    const moving = from.messages.filter((m) => uids.includes(m.uid));
    from.messages = from.messages.filter((m) => !uids.includes(m.uid));
    for (const m of moving) target.messages.push({ ...m, uid: box.nextUid++ });
  }

  send(mailboxId: string, input: MailSendInput): MailSent {
    const box = find(this.customer, mailboxId, this.down);
    const sent = box.folders.find((f) => f.specialUse === "sent");
    if (sent) {
      sent.messages.push({
        uid: box.nextUid++,
        subject: input.subject,
        from: { name: box.displayName, address: box.address },
        to: input.to.map((address) => ({ name: null, address })),
        cc: (input.cc ?? []).map((address) => ({ name: null, address })),
        date: Date.now(),
        seen: true,
        flagged: false,
        html: null,
        text: input.text,
        attachments: (input.attachments ?? []).map((a) => ({ filename: a.filename, contentType: a.contentType, data: a.data })),
        messageId: `<mock-sent-${Date.now()}@mail.example>`,
      });
    }
    return { sent: true, savedToSent: Boolean(sent) };
  }
}
