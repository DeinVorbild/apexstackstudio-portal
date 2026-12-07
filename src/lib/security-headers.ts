/**
 * Content-Security-Policy des Panels. Läuft in der Middleware (Edge) – ohne Node-Module.
 *
 * Produktion: Skripte und Styles nur von der eigenen Adresse und nur mit dem Nonce dieser Anfrage,
 * kein Einbetten in fremde Seiten, Formulare nur an die eigene Adresse, keine Plugins.
 * Entwicklung: zusätzlich, was Next für das Neuladen braucht ('unsafe-eval', Inline-Styles, WebSocket).
 */
export function buildCsp(options: { nonce: string; dev: boolean; https: boolean }): string {
  const { nonce, dev, https } = options;
  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "frame-src 'self'", // nur der Rahmen für den Inhalt einer Mail (/okvir/posta)
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
  ];
  if (https) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export const HSTS_VALUE = "max-age=63072000; includeSubDomains";
