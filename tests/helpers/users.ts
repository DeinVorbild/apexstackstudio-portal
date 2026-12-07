import { register, type RequestMeta } from "@/server/auth";
import { panelData } from "@/server/cc/client";
import { createMockInvitation } from "@/server/cc/mock/adapter";
import { MOCK_CUSTOMERS, type MockCustomerKey } from "@/server/cc/mock/sample";
import type { SessionUser } from "@/server/session";

export const META: RequestMeta = { ip: "203.0.113.7", userAgent: "vitest" };
export const PASSWORD = "sehr-langes-passwort-1";

let counter = 0;

/** Legt über eine Einladung ein Konto an – derselbe Weg wie im Browser. */
export async function registerUser(
  customer: MockCustomerKey = "test",
  options: { email?: string; name?: string; password?: string } = {},
): Promise<{ user: SessionUser; token: string; email: string; password: string; inviteToken: string }> {
  counter += 1;
  // Die Bremsen des Panels (Registrierungen je Adresse, Einladungs-Aufrufe je Minute) sollen
  // die Vorbereitung der Tests nicht treffen: jede Registrierung von einer eigenen Adresse,
  // Zähler der Einladungen vorher geleert.
  panelData().clear();
  const meta = { ...META, ip: `203.0.113.${(counter % 200) + 20}-${counter}` };
  const email = options.email ?? `person${counter}@${customer}.example`;
  const password = options.password ?? PASSWORD;
  const inviteToken = createMockInvitation(customer, { email, name: options.name ?? "Ana Test" });
  const result = await register(
    { token: inviteToken, name: options.name ?? "Ana Test", password, language: MOCK_CUSTOMERS[customer].customer.language },
    meta,
  );
  if (!result.ok) throw new Error(`Registrierung im Test fehlgeschlagen: ${result.reason}`);
  return { user: result.user, token: result.token, email, password, inviteToken };
}
