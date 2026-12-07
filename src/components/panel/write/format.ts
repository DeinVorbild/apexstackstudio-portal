/** Anzeige-Hilfen der Bereiche zum Mitmachen – rein rechnerisch, in jedem Browser gleich. */

/** Dezimalzeichen der Sprache („2,4 MB“ bzw. “2.4 MB”). */
export function decimalMark(locale: string): "," | "." {
  return locale.toLowerCase().startsWith("en") ? "." : ",";
}

/** Dateigröße kurz: „512 B“, „340 KB“, „2,4 MB“. */
export function formatBytes(bytes: number, mark: "," | "." = ","): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1000) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  const text = mb >= 100 ? String(Math.round(mb)) : (Math.round(mb * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return `${text.replace(".", mark)} MB`;
}

/** Welches Bild zu einer Datei passt. */
export type FileKind = "image" | "pdf" | "sheet" | "text" | "archive" | "other";

export function fileKind(name: string, mime = ""): FileKind {
  const ext = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
  if (mime.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "heic", "heif", "svg"].includes(ext)) return "image";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (ext === "xlsx") return "sheet";
  if (ext === "docx" || ext === "txt" || mime === "text/plain") return "text";
  if (ext === "zip" || mime === "application/zip") return "archive";
  return "other";
}

/** Nur http(s)-Adressen dürfen ein Link werden. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Adresse ohne Schema und ohne Schrägstrich am Ende – zum Anzeigen. */
export function displayUrl(href: string): string {
  return href.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}
