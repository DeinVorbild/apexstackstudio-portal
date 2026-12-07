import "server-only";
import type { BoundPanelData } from "@/server/cc/panel-data";
import type { Lang } from "@/server/cc/types";
import { loadReportPdf } from "./data";
import type { Raw } from "./params";

/**
 * Antwort für `GET /api/reports/<monat>/pdf`: das PDF des Monatsberichts, vom Panel selbst
 * ausgeliefert. Der Browser bekommt nie eine Adresse des Control Centers.
 *
 * - `{ invalid }`: Monat nicht genau `JJJJ-MM` oder Sprache nicht me|en|de → der Handler antwortet 400.
 * - Fehler der Datenschicht (fremder Monat → not_found, Störung → unavailable …) werden als CcError
 *   weitergereicht; der Rahmen der API (`apiRoute`) macht daraus eine neutrale Antwort.
 */
export async function reportPdfResponse(
  panel: BoundPanelData,
  rawMonth: Raw,
  rawLang: Raw | null,
  accountLang: Lang,
): Promise<Response | { invalid: "month" | "lang" }> {
  const result = await loadReportPdf(panel, rawMonth, rawLang, accountLang);
  if (!result.ok) return { invalid: result.field };

  const { file, month } = result;
  const bytes = file.data;
  // Nur ein echtes PDF geht an den Browser – alles andere wäre eine falsche Antwort des Control Centers.
  const isPdf = bytes.byteLength > 4 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
  if (!isPdf) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });

  // Dateiname immer aus dem geprüften Monat – nie aus einer fremden Kopfzeile.
  const name = `izvjestaj-${month}.pdf`;
  return new Response(new Blob([bytes as BlobPart], { type: "application/pdf" }).stream(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
