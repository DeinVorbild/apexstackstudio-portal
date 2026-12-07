import "server-only";

/**
 * Kleinstes gültiges PDF (eine Seite, Helvetica) für die Beispieldaten: Rechnung, Angebot,
 * Monatsbericht, Beispieldateien. Nur ASCII – mehr braucht ein Platzhalter nicht.
 */
export function samplePdf(lines: string[]): Uint8Array {
  const esc = (s: string) =>
    s
      .replace(/[^\x20-\x7e]/g, "?")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  const content = [
    "BT",
    "/F1 18 Tf",
    "72 770 Td",
    "24 TL",
    ...lines.map((line, i) => (i === 0 ? `(${esc(line)}) Tj` : `T* (${esc(line)}) Tj`)),
    "ET",
  ].join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
  ];

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

export function sampleSvg(label: string): Uint8Array {
  const safe = label.replace(/[^A-Za-z0-9 .-]/g, "");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80" width="240" height="80">` +
    `<rect width="240" height="80" rx="12" fill="#f3efe8"/>` +
    `<text x="120" y="48" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#15120f">${safe}</text>` +
    `</svg>`;
  return new Uint8Array(Buffer.from(svg, "utf8"));
}
