import { apiError, apiJson, apiRoute } from "@/server/api";
import { idempotencyKey, invalid, notFound, panelWithFeature, readCapped } from "@/server/api-write";
import {
  FILE_MAX_BYTES,
  checkFile,
  cleanFileName,
  isFileCategory,
  isId,
  mimeForName,
} from "@/components/panel/write/rules";

export const dynamic = "force-dynamic";

/** Spielraum für die Trennzeilen und die übrigen Felder des Formulars */
const FORM_OVERHEAD = 64 * 1024;

/**
 * POST /api/files   (multipart/form-data: file, optional projectId, category)
 * Lädt genau eine Datei hoch – aus dem Bereich „Fajlovi“, als Anhang im Chat, zu einer Anfrage in „Dodaci“
 * und als Screenshot zu einer Fehlermeldung.
 *
 * Geprüft wird hier dasselbe wie im Browser (Endung, 25 MB), verbindlich prüft das Control Center
 * (auch, ob der Inhalt zur Endung passt): 413 = zu groß, 415 = Typ nicht erlaubt.
 * Der Dateityp wird aus der Endung bestimmt, nicht aus der Angabe des Browsers.
 */
export const POST = apiRoute({ auth: true }, async (request, session) => {
  const panel = await panelWithFeature(session, (f) => f.files || f.chat || f.requests === true || f.issues === true);
  if (!panel) return notFound();

  const key = idempotencyKey(request);
  if (key === null) return invalid({ idempotencyKey: "format" });

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) return invalid({ file: "required" });

  const raw = await readCapped(request, FILE_MAX_BYTES + FORM_OVERHEAD);
  if (!raw) return apiError(413, "too_large");

  let form: FormData;
  try {
    form = await new Response(raw, { headers: { "content-type": contentType } }).formData();
  } catch {
    return invalid({ file: "required" });
  }

  const files = form.getAll("file");
  const file = files[0];
  if (files.length !== 1 || !(file instanceof File)) return invalid({ file: "required" });

  const name = cleanFileName(file.name);
  const problem = checkFile({ name, size: file.size });
  if (problem === "type") return apiError(415, "unsupported_type");
  if (problem === "tooLarge") return apiError(413, "too_large");
  if (problem === "empty") return invalid({ file: "empty" });
  const mime = mimeForName(name);
  if (!mime) return apiError(415, "unsupported_type");

  // Projekt: nur eines, das dieser Kunde im Panel sieht (aus /me – nie ungeprüft vom Browser)
  const rawProject = form.get("projectId");
  let projectId: string | null = null;
  if (typeof rawProject === "string" && rawProject !== "") {
    if (!isId(rawProject)) return invalid({ projectId: "unknown" });
    const me = await panel.getMe();
    if (!me.projects.some((p) => p.id === rawProject)) return invalid({ projectId: "unknown" });
    projectId = rawProject;
  } else if (rawProject !== null && typeof rawProject !== "string") {
    return invalid({ projectId: "unknown" });
  }

  const rawCategory = form.get("category");
  if (rawCategory !== null && rawCategory !== "" && !isFileCategory(rawCategory)) return invalid({ category: "unknown" });
  const category = isFileCategory(rawCategory) ? rawCategory : undefined;

  const data = new Uint8Array(await file.arrayBuffer());
  const saved = await panel.uploadFile({ name, mime, data, projectId, category, idempotencyKey: key });
  return apiJson(
    {
      id: saved.id,
      name: saved.name,
      sizeBytes: saved.sizeBytes,
      mime: saved.mime,
      uploadedAt: saved.uploadedAt,
      uploadedBy: saved.uploadedBy,
      uploaderName: saved.uploaderName,
      projectId: saved.projectId,
      category: saved.category,
    },
    201,
  );
});
