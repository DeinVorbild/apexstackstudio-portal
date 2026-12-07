import "server-only";
import type { MailMessage } from "./cc/types";

/**
 * Dokument für den Rahmen, in dem „E-pošta“ den Inhalt einer Mail zeigt (/okvir/posta/…).
 */

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

/** Reiner Text: maskieren, Adressen als Link (nur http/https), Zeilenumbrüche bleiben. */
export function textToHtml(text: string): string {
  const escaped = escapeHtml(text);
  const linked = escaped.replace(
    /\bhttps?:\/\/[^\s<>"']{1,2000}/g,
    (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer nofollow">${url}</a>`,
  );
  return `<div class="plain">${linked}</div>`;
}

const STYLE = `
html,body{margin:0;padding:0;background:#fff}
body{font:15px/1.6 Inter,"Helvetica Neue",Arial,system-ui,sans-serif;color:#15120f;overflow-wrap:anywhere;padding:2px 2px 8px}
img{max-width:100%;height:auto}
table{max-width:100%}
a{color:#a63409}
pre{white-space:pre-wrap}
blockquote{margin:0 0 0 .4em;padding-left:.9em;border-left:3px solid #e8e2d8;color:#57514a}
.plain{white-space:pre-wrap}
`;

export function mailFrameDocument(m: Pick<MailMessage, "html" | "text">): string {
  const body = m.html && m.html.trim() !== "" ? m.html : textToHtml(m.text ?? "");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><base target="_blank"><style>${STYLE}</style></head><body>${body}</body></html>`;
}

export function mailFrameCsp(images: boolean): string {
  return [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    images ? "img-src data: https: http:" : "img-src data:",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    // ohne allow-scripts: Im Rahmen läuft nie ein Skript. allow-same-origin nur, damit die Seite die Höhe messen kann.
    "sandbox allow-same-origin allow-popups allow-popups-to-escape-sandbox",
  ].join("; ");
}

export function mailFrameHeaders(images: boolean): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": mailFrameCsp(images),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

export function mailFrameError(status: number): Response {
  return new Response(`<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>`, {
    status,
    headers: mailFrameHeaders(false),
  });
}
