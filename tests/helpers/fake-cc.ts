import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Kleines Control Center für die Tests des Adapters „portalV1“: ein echter HTTP-Server auf
 * 127.0.0.1, der sich Aufrufe merkt und je Pfad eine vorgegebene Antwort gibt. So läuft der ganze
 * Weg durch fetch – Kopfzeilen, Adressen, Zeitlimit, Fehler.
 */
export interface Recorded {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
  raw: Buffer;
}

export interface PlainReply {
  status: number;
  json?: unknown;
  headers?: Record<string, string>;
  body?: string | Buffer;
  delayMs?: number;
}
export type Reply = PlainReply | ((req: Recorded) => PlainReply);

export interface FakeCc {
  baseUrl: string;
  calls: Recorded[];
  /** Antwort für „METHODE /pfad“ (ohne Query) festlegen */
  on(route: string, reply: Reply): void;
  reset(): void;
  close(): Promise<void>;
}

export async function startFakeCc(): Promise<FakeCc> {
  const routes = new Map<string, Reply>();
  const calls: Recorded[] = [];

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      const recorded: Recorded = {
        method: req.method ?? "",
        url: req.url ?? "",
        headers: req.headers,
        body: raw.toString("utf8"),
        raw,
      };
      calls.push(recorded);
      const path = (req.url ?? "").split("?")[0] ?? "";
      const key = `${req.method} ${path.replace(/^\/api\/portal\/v1/, "")}`;
      const reply = routes.get(key) ?? { status: 404, json: { error: { code: "not_found", message: "unbekannt" } } };
      const final: PlainReply = typeof reply === "function" ? reply(recorded) : reply;
      const send = () => {
        const headers: Record<string, string> = { ...(final.headers ?? {}) };
        let body: string | Buffer = final.body ?? "";
        if (final.json !== undefined) {
          headers["content-type"] = "application/json; charset=utf-8";
          body = JSON.stringify(final.json);
        }
        res.writeHead(final.status, headers);
        res.end(body);
      };
      if (final.delayMs) setTimeout(send, final.delayMs);
      else send();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}/api/portal/v1`,
    calls,
    on: (route, reply) => void routes.set(route, reply),
    reset: () => {
      routes.clear();
      calls.length = 0;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
