"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { goToLogin, uploadFile, type ApiFailure, type UploadedFile } from "./client-api";
import { checkFile, newIdempotencyKey, type FileProblem } from "./rules";

export type UploadProblem = FileProblem | "mismatch" | "project" | "network" | "failed";

export interface UploadEntry {
  localId: string;
  /** Idempotency-Key dieser Datei – bleibt beim Wiederholen derselbe */
  key: string;
  /** `null` bei einer schon hochgeladenen Datei, die nur zurück in die Liste gelegt wurde */
  file: File | null;
  name: string;
  size: number;
  projectId: string | null;
  category?: string;
  status: "waiting" | "uploading" | "done" | "failed";
  percent: number;
  problem?: UploadProblem;
  uploaded?: UploadedFile;
}

/** Übersetzt die Antwort des Servers in den Grund, den der Kunde liest. */
export function uploadProblem(failure: ApiFailure): UploadProblem {
  switch (failure.problem) {
    case "tooLarge":
      return "tooLarge";
    case "unsupportedType":
      // die Endung war erlaubt (im Browser geprüft) – also passt der Inhalt nicht dazu
      return "mismatch";
    case "invalid":
      if (failure.fields?.projectId) return "project";
      if (failure.fields?.file === "empty") return "empty";
      return "failed";
    case "network":
      return "network";
    default:
      return "failed";
  }
}

/**
 * Warteschlange zum Hochladen: Dateien gehen NACHEINANDER hoch (schont die Grenze von 30 Dateien
 * pro Minute), jede mit eigenem Fortschritt und eigener Fehlermeldung. Typ und Größe werden schon
 * hier geprüft – eine abgelehnte Datei erscheint sofort mit ihrem Grund, ohne dass etwas gesendet
 * wird. Bei 429 wartet die Schlange so lange, wie der Server verlangt, und macht dann weiter.
 */
export function useUploadQueue(options: { onUploaded?: (entry: UploadEntry) => void } = {}) {
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const entriesRef = useRef<UploadEntry[]>([]);
  const active = useRef<{ localId: string; abort: () => void } | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const onUploaded = useRef(options.onUploaded);
  onUploaded.current = options.onUploaded;

  const commit = useCallback((next: UploadEntry[]) => {
    entriesRef.current = next;
    if (alive.current) setEntries(next);
  }, []);

  const patch = useCallback(
    (localId: string, change: Partial<UploadEntry>) => {
      commit(entriesRef.current.map((e) => (e.localId === localId ? { ...e, ...change } : e)));
    },
    [commit],
  );

  const pump = useCallback(() => {
    if (!alive.current || active.current || pause.current) return;
    const next = entriesRef.current.find((e) => e.status === "waiting" && e.file !== null);
    if (!next || !next.file) return;
    const handle = uploadFile(next.file, {
      key: next.key,
      projectId: next.projectId,
      category: next.category,
      onProgress: (percent) => patch(next.localId, { percent }),
    });
    active.current = { localId: next.localId, abort: handle.abort };
    patch(next.localId, { status: "uploading", percent: 0, problem: undefined });
    void handle.done.then((result) => {
      if (active.current?.localId === next.localId) active.current = null;
      if (!alive.current) return;
      const still = entriesRef.current.find((e) => e.localId === next.localId);
      if (!still) {
        pump(); // inzwischen entfernt
        return;
      }
      if (result.ok) {
        const done: UploadEntry = { ...still, status: "done", percent: 100, uploaded: result.data };
        commit(entriesRef.current.map((e) => (e.localId === next.localId ? done : e)));
        onUploaded.current?.(done);
      } else if (result.problem === "unauthorized") {
        goToLogin();
        return;
      } else if (result.problem === "rateLimited") {
        patch(next.localId, { status: "waiting", percent: 0 });
        pause.current = setTimeout(() => {
          pause.current = null;
          pump();
        }, result.retryAfterMs ?? 30_000);
        return;
      } else {
        patch(next.localId, { status: "failed", percent: 0, problem: uploadProblem(result) });
      }
      pump();
    });
  }, [commit, patch]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      active.current?.abort();
      active.current = null;
      if (pause.current) clearTimeout(pause.current);
      pause.current = null;
    };
  }, []);

  const add = useCallback(
    (files: File[], meta: { projectId?: string | null; category?: string } = {}) => {
      const fresh = files.map((file): UploadEntry => {
        const problem = checkFile({ name: file.name, size: file.size });
        return {
          localId: newIdempotencyKey(),
          key: newIdempotencyKey(),
          file,
          name: file.name,
          size: file.size,
          projectId: meta.projectId ?? null,
          category: meta.category,
          status: problem ? "failed" : "waiting",
          percent: 0,
          problem: problem ?? undefined,
        };
      });
      commit([...entriesRef.current, ...fresh]);
      pump();
    },
    [commit, pump],
  );

  const remove = useCallback(
    (localId: string) => {
      if (active.current?.localId === localId) active.current.abort();
      commit(entriesRef.current.filter((e) => e.localId !== localId));
    },
    [commit],
  );

  /** Erneut versuchen – nur sinnvoll, wenn die Datei selbst in Ordnung ist (Verbindung, Störung). */
  const retry = useCallback(
    (localId: string) => {
      const entry = entriesRef.current.find((e) => e.localId === localId);
      if (!entry || !entry.file || entry.status !== "failed" || checkFile({ name: entry.name, size: entry.size })) return;
      patch(localId, { status: "waiting", percent: 0, problem: undefined });
      pump();
    },
    [patch, pump],
  );

  const clear = useCallback(
    (keep: (entry: UploadEntry) => boolean = () => false) => {
      commit(entriesRef.current.filter((e) => e.status === "waiting" || e.status === "uploading" || keep(e)));
    },
    [commit],
  );

  /** Schon hochgeladene Dateien zurück in die Liste legen (eine verworfene Nachricht wird wieder zum Entwurf). */
  const restore = useCallback(
    (files: UploadedFile[]) => {
      const back = files.map(
        (uploaded): UploadEntry => ({
          localId: newIdempotencyKey(),
          key: newIdempotencyKey(),
          file: null,
          name: uploaded.name,
          size: uploaded.sizeBytes,
          projectId: null,
          status: "done",
          percent: 100,
          uploaded,
        }),
      );
      commit([...entriesRef.current, ...back]);
    },
    [commit],
  );

  const reset = useCallback(() => {
    active.current?.abort();
    commit([]);
  }, [commit]);

  const busy = entries.some((e) => e.status === "waiting" || e.status === "uploading");
  return { entries, add, remove, retry, clear, restore, reset, busy };
}

/** Lässt sich ein Fehler durch „erneut versuchen“ beheben? (Nicht bei falschem Typ, zu großer oder leerer Datei.) */
export function canRetryUpload(entry: UploadEntry): boolean {
  return entry.status === "failed" && (entry.problem === "network" || entry.problem === "failed");
}
