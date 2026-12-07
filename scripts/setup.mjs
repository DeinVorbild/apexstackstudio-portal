/**
 * Erste Einrichtung für die Entwicklung: legt .env.local aus .env.example an und trägt ein
 * frisches, zufälliges APEX_CC_KEY_SECRET ein. Der Wert wird nie angezeigt.
 *
 *   npm run setup
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";

const target = ".env.local";
if (fs.existsSync(target)) {
  const current = fs.readFileSync(target, "utf8");
  if (/^APEX_CC_KEY_SECRET=.+$/m.test(current)) {
    console.log(".env.local gibt es schon (mit APEX_CC_KEY_SECRET) – nichts geändert.");
    process.exit(0);
  }
  const secret = randomBytes(32).toString("base64");
  const next = /^APEX_CC_KEY_SECRET=.*$/m.test(current)
    ? current.replace(/^APEX_CC_KEY_SECRET=.*$/m, `APEX_CC_KEY_SECRET=${secret}`)
    : `${current.replace(/\n*$/, "\n")}APEX_CC_KEY_SECRET=${secret}\n`;
  fs.writeFileSync(target, next, { mode: 0o600 });
  console.log(".env.local ergänzt: APEX_CC_KEY_SECRET neu erzeugt (Wert wird nicht angezeigt).");
  process.exit(0);
}

const template = fs.readFileSync(".env.example", "utf8");
const secret = randomBytes(32).toString("base64");
fs.writeFileSync(target, template.replace(/^APEX_CC_KEY_SECRET=.*$/m, `APEX_CC_KEY_SECRET=${secret}`), { mode: 0o600 });
console.log(".env.local angelegt (Beispielmodus, APEX_CC_KEY_SECRET frisch erzeugt – Wert wird nicht angezeigt).");
