import { apiError, apiJson, apiRoute } from "@/server/api";
import { idempotencyKey, invalid, notFound, readCapped } from "@/server/api-write";
import { isMailboxId, mailPanel } from "@/server/mail-api";
import { cleanFileName } from "@/components/panel/write/rules";
import {
  MAIL_ATTACHMENTS_MAX,
  MAIL_ATTACHMENTS_MAX_BYTES,
  MAIL_MAX_RECIPIENTS,
  MAIL_SUBJECT_MAX,
  MAIL_TEXT_MAX,
  isEmailAddress,
} from "@/components/panel/mail/rules";

export const dynamic = "force-dynamic";

/** Spielraum für Trennzeilen und das Feld „message“ */
const FORM_OVERHEAD = 512 * 1024;
const CONTENT_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/i;

function addressList(value: unknown, required: boolean): string[] | null {
  if (value === undefined) return required ? null : [];
  if (!Array.isArray(value) || value.length > MAIL_MAX_RECIPIENTS) return null;
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== "string") return null;
    const a = v.trim();
    if (!isEmailAddress(a)) return null;
    out.push(a);
  }
  if (required && out.length === 0) return null;
  return out;
}

/**
 * POST /api/mail/<postfach>/send   (multipart/form-data)
 *   message: JSON { to[], cc?[], bcc?[], subject, text, inReplyTo? }
 *   file:    Anhänge (beliebig viele Felder „file“, höchstens 20, zusammen 25 MB)
 * Versendet über den Mailserver des Kunden; eine Kopie landet in „Poslato“.
 */
export function POST(request: Request, context: { params: Promise<{ mailbox: string }> }) {
  return apiRoute({ auth: true }, async (req, session) => {
    const { mailbox } = await context.params;
    if (!isMailboxId(mailbox)) return notFound();

    const key = idempotencyKey(req);
    if (key === null) return invalid({ idempotencyKey: "format" });

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) return invalid();
    const raw = await readCapped(req, MAIL_ATTACHMENTS_MAX_BYTES + FORM_OVERHEAD);
    if (!raw) return apiError(413, "too_large");
    let form: FormData;
    try {
      form = await new Response(raw, { headers: { "content-type": contentType } }).formData();
    } catch {
      return invalid();
    }

    const rawMessage = form.get("message");
    if (typeof rawMessage !== "string" || rawMessage.length > MAIL_TEXT_MAX + 64 * 1024) return invalid();
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(rawMessage);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid();
      message = parsed as Record<string, unknown>;
    } catch {
      return invalid();
    }

    const to = addressList(message.to, true);
    if (!to) return invalid({ to: "format" });
    const cc = addressList(message.cc, false);
    if (!cc) return invalid({ cc: "format" });
    const bcc = addressList(message.bcc, false);
    if (!bcc) return invalid({ bcc: "format" });
    if (typeof message.subject !== "string" || message.subject.length > MAIL_SUBJECT_MAX) return invalid({ subject: "format" });
    if (typeof message.text !== "string" || message.text.length > MAIL_TEXT_MAX) return invalid({ text: "format" });
    if (message.subject.trim() === "" && message.text.trim() === "") return invalid({ text: "required" });
    const inReplyTo =
      typeof message.inReplyTo === "string" && message.inReplyTo.length <= 998 && !/[\r\n]/.test(message.inReplyTo)
        ? message.inReplyTo
        : undefined;

    const files = form.getAll("file");
    if (files.length > MAIL_ATTACHMENTS_MAX) return invalid({ attachments: "too_many" });
    const attachments: Array<{ filename: string; contentType: string; data: Uint8Array }> = [];
    let total = 0;
    for (const file of files) {
      if (!(file instanceof File)) return invalid({ attachments: "format" });
      const filename = cleanFileName(file.name) || "prilog";
      total += file.size;
      if (total > MAIL_ATTACHMENTS_MAX_BYTES) return apiError(413, "too_large");
      const type = file.type && CONTENT_TYPE.test(file.type) ? file.type.toLowerCase() : "application/octet-stream";
      attachments.push({ filename, contentType: type, data: new Uint8Array(await file.arrayBuffer()) });
    }

    const panel = await mailPanel(session);
    if (!panel) return notFound();
    const result = await panel.sendMail(
      mailbox,
      { to, cc, bcc, subject: message.subject.replace(/[\r\n]+/g, " ").trim(), text: message.text, inReplyTo, attachments },
      key,
    );
    return apiJson(result, 201);
  })(request);
}
