/**
 * „E-pošta“ im Browser: Typen der Antworten aus /api/mail und die Aufrufe dorthin.
 * Adressen entstehen nur hier, aus Kennungen der Antworten – nie aus einer Eingabe.
 */
import { apiCall, failure, type ApiResult } from "@/components/panel/write/client-api";

export type SpecialUse = "inbox" | "sent" | "drafts" | "trash" | "junk" | "archive" | "flagged";

export interface Mailbox {
  id: string;
  address: string;
  displayName: string | null;
  status: "ok" | "error" | "unknown";
}

export interface Address {
  name: string | null;
  address: string;
}

export interface Folder {
  path: string;
  name: string;
  specialUse: SpecialUse | null;
  total: number;
  unseen: number;
}

export interface ListItem {
  uid: number;
  subject: string;
  from: Address | null;
  to: Address[];
  date: string | null;
  seen: boolean;
  flagged: boolean;
  hasAttachments: boolean;
  preview: string;
  sizeBytes: number;
}

export interface MailListPage {
  folder: string;
  total: number;
  page: number;
  pageSize: number;
  items: ListItem[];
}

export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export interface Message {
  uid: number;
  folder: string;
  subject: string;
  from: Address | null;
  to: Address[];
  cc: Address[];
  replyTo: Address[];
  date: string | null;
  messageId: string | null;
  seen: boolean;
  flagged: boolean;
  hasHtml: boolean;
  text: string | null;
  hasRemoteImages: boolean;
  attachments: Attachment[];
}

/** Mailserver des Kunden nicht erreichbar (502 mail_unavailable) */
export function isMailDown(result: ApiResult<unknown>): boolean {
  return !result.ok && result.status === 502;
}

const base = (mailboxId: string) => `/api/mail/${encodeURIComponent(mailboxId)}`;

export function loadFolders(mailboxId: string, signal?: AbortSignal) {
  return apiCall<{ items: Folder[] }>(`${base(mailboxId)}/folders`, { signal });
}

export function loadList(mailboxId: string, folder: string, page: number, query: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ folder, page: String(page) });
  if (query) params.set("q", query);
  return apiCall<MailListPage>(`${base(mailboxId)}/messages?${params.toString()}`, { signal });
}

export function loadMessage(mailboxId: string, folder: string, uid: number, images: boolean, signal?: AbortSignal) {
  const params = new URLSearchParams({ folder });
  if (images) params.set("images", "1");
  return apiCall<Message>(`${base(mailboxId)}/messages/${uid}?${params.toString()}`, { signal });
}

export function frameUrl(mailboxId: string, folder: string, uid: number, images: boolean): string {
  const params = new URLSearchParams({ folder });
  if (images) params.set("images", "1");
  return `/okvir/posta/${encodeURIComponent(mailboxId)}/${uid}?${params.toString()}`;
}

export function attachmentUrl(mailboxId: string, folder: string, uid: number, attachmentId: string): string {
  return `${base(mailboxId)}/messages/${uid}/attachments/${encodeURIComponent(attachmentId)}?${new URLSearchParams({ folder }).toString()}`;
}

export function setFlags(mailboxId: string, folder: string, uids: number[], flags: { seen?: boolean; flagged?: boolean }) {
  return apiCall<null>(`${base(mailboxId)}/flags`, { json: { folder, uids, ...flags } });
}

export function moveMessages(mailboxId: string, folder: string, uids: number[], to: string) {
  return apiCall<null>(`${base(mailboxId)}/move`, { json: { folder, uids, to } });
}

export interface Outgoing {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
}

export async function sendMessage(
  mailboxId: string,
  message: Outgoing,
  files: File[],
  idempotencyKey: string,
): Promise<ApiResult<{ sent: true; savedToSent: boolean }>> {
  const form = new FormData();
  form.append("message", JSON.stringify(message));
  for (const file of files) form.append("file", file, file.name);
  let response: Response;
  try {
    response = await fetch(`${base(mailboxId)}/send`, {
      method: "POST",
      body: form,
      headers: { Accept: "application/json", "Idempotency-Key": idempotencyKey },
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    return { ok: false, problem: "network", status: 0, retryAfterMs: null };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) return failure(response.status, response.headers.get("retry-after"), body);
  return { ok: true, status: response.status, data: body as { sent: true; savedToSent: boolean } };
}

export function displayName(a: Address | null | undefined): string {
  if (!a) return "";
  return a.name?.trim() || a.address;
}

/** Ordner in fester Reihenfolge: Eingang, Gesendet, Entwürfe, Archiv, Spam, Papierkorb, dann eigene */
const ORDER: Record<SpecialUse, number> = { inbox: 0, flagged: 1, sent: 2, drafts: 3, archive: 4, junk: 5, trash: 6 };

export function sortFolders(folders: Folder[]): Folder[] {
  return [...folders].sort((a, b) => {
    const oa = a.specialUse ? ORDER[a.specialUse] : 10;
    const ob = b.specialUse ? ORDER[b.specialUse] : 10;
    return oa - ob || a.name.localeCompare(b.name);
  });
}
