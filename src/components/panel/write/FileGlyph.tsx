import { File, FileArchive, FileImage, FileSpreadsheet, FileText, type LucideIcon } from "lucide-react";
import { fileKind, type FileKind } from "./format";

const ICONS: Record<FileKind, LucideIcon> = {
  image: FileImage,
  pdf: FileText,
  sheet: FileSpreadsheet,
  text: FileText,
  archive: FileArchive,
  other: File,
};

/** Symbol passend zur Art einer Datei (Bild, PDF, Tabelle, Text, Archiv). Rein dekorativ. */
export function FileGlyph({ name, mime, className = "h-5 w-5" }: { name: string; mime?: string; className?: string }) {
  const Icon = ICONS[fileKind(name, mime)];
  return <Icon aria-hidden="true" className={`${className} shrink-0`} strokeWidth={1.75} />;
}
