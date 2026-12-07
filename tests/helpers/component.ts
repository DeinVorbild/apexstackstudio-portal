import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

/**
 * Lädt einen Baustein (.tsx) für einen Test ohne Browser. Die Tests laufen ohne JSX-Übersetzung
 * (tsconfig: jsx „preserve“, wie Next es verlangt) – deshalb wird der Baustein hier einmal mit
 * esbuild gebündelt (eigene Dateien hinein, Pakete bleiben außen) und dann geladen.
 */
const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "node_modules", ".cache", "apex-portal-tests");

export async function loadComponent<T = Record<string, unknown>>(entry: string): Promise<T> {
  fs.mkdirSync(OUT, { recursive: true });
  const outfile = path.join(OUT, `${path.basename(entry).replace(/\W+/g, "-")}-${process.pid}.mjs`);
  await build({
    entryPoints: [path.join(ROOT, entry)],
    outfile,
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    packages: "external",
    tsconfig: path.join(ROOT, "tsconfig.json"),
    logLevel: "silent",
  });
  try {
    return (await import(/* @vite-ignore */ pathToFileURL(outfile).href)) as T;
  } finally {
    fs.rmSync(outfile, { force: true });
  }
}
