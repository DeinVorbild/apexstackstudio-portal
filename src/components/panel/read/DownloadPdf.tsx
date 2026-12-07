"use client";

import { useState, type MouseEvent } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { buttonClasses } from "@/components/Button";

/**
 * PDF herunterladen. Ein echter Link auf die eigene Adresse des Panels (`/api/reports/<monat>/pdf`) –
 * geht ohne JavaScript und mit der Tastatur. Mit JavaScript holt der Knopf die Datei selbst, zeigt
 * währenddessen „lädt“ und bei einer Störung eine verständliche Meldung statt einer leeren Seite.
 */
export function DownloadPdf({
  href,
  fileName,
  label,
  busyLabel,
  errors,
  variant = "primary",
}: {
  href: string;
  fileName: string;
  label: string;
  busyLabel: string;
  errors: { notFound: string; later: string };
  variant?: "primary" | "secondary";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(href, { credentials: "same-origin", cache: "no-store" });
      if (response.status === 401) {
        // Sitzung beendet: zur Anmeldung
        window.location.assign("/prijava");
        return;
      }
      if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("application/pdf")) {
        setError(response.status === 404 ? errors.notFound : errors.later);
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError(errors.later);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex max-w-full flex-col items-start gap-2">
      <a href={href} download={fileName} onClick={onClick} aria-busy={busy || undefined} className={buttonClasses(variant, "md")}>
        {busy ? (
          <LoaderCircle aria-hidden="true" className="site-spin h-4 w-4" strokeWidth={2} />
        ) : (
          <Download aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        )}
        {busy ? busyLabel : label}
      </a>
      <span role="alert" className={error ? "text-site-small font-medium text-site-danger" : "sr-only"}>
        {error ?? ""}
      </span>
    </span>
  );
}
