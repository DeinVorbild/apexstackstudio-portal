import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeAll, describe, expect, it } from "vitest";
import type { ChatView as ChatViewType } from "@/components/panel/write/chat/ChatView";
import type { ChatItem } from "@/components/panel/write/chat-model";
import { loadComponent } from "../helpers/component";
import de from "@/messages/de.json";
import deWrite from "@/messages/de.write.json";
import me from "@/messages/me.json";
import meWrite from "@/messages/me.write.json";

/**
 * Der Chat, wie ihn der Server ausliefert (ohne Browser): leerer Zustand, Reihenfolge, Seiten,
 * Tagestrenner, Gelesen-Anzeige – und dass Text nie als HTML ausgegeben wird.
 */

const NOW = Date.parse("2026-11-15T12:00:00.000Z");

let ChatView: typeof ChatViewType;

beforeAll(async () => {
  ({ ChatView } = await loadComponent<{ ChatView: typeof ChatViewType }>("src/components/panel/write/chat/ChatView.tsx"));
});

function render(props: Partial<Parameters<typeof ChatViewType>[0]>, lang: "me" | "de" = "me"): string {
  const messages = lang === "me" ? { ...me, ...meWrite } : { ...de, ...deWrite };
  const view = createElement(ChatView, {
    eyebrow: "Test d.o.o.",
    initialMessages: [],
    initialHasMore: false,
    initialUnread: 0,
    initialReadUpTo: null,
    userName: "Ana Test",
    now: NOW,
    canAttach: true,
    ...props,
  });
  return renderToString(
    createElement(NextIntlClientProvider, {
      locale: lang === "me" ? "sr-Latn-ME" : "de-DE",
      messages,
      timeZone: "Europe/Podgorica",
      now: new Date(NOW),
      children: view,
    }),
  );
}

function msg(id: string, from: ChatItem["from"], at: string, text: string, extra: Partial<ChatItem> = {}): ChatItem {
  return { id, at, from, authorName: from === "customer" ? "Ana Test" : "Leo", text, attachments: [], ...extra };
}

const CONVERSATION: ChatItem[] = [
  msg("1001", "customer", "2026-11-13T10:05:00.000Z", "Zdravo, kad mogu da vidim nove tekstove?"),
  msg("1002", "apexstack", "2026-11-14T09:12:00.000Z", "Zdravo! Tekstovi su spremni."),
  msg("5000", "customer", "2026-11-15T08:00:00.000Z", "Hvala!", {
    attachments: [{ fileId: "f0000000-0000-4000-8000-000000000002", name: "logo.svg", sizeBytes: 2516582, mime: "image/svg+xml" }],
  }),
  msg("5001", "apexstack", "2026-11-15T08:30:00.000Z", "Pogledaj https://pregled.test-doo.example/novo."),
];

describe("Chat, wie der Server ihn ausliefert", () => {
  it("leer: ein freundlicher erster Satz, Eingabefeld bereit, keine Liste", () => {
    const html = render({});
    expect(html).toContain("Napiši nam prvu poruku");
    expect(html).toContain("Pitanje, ideja ili materijal za projekat");
    expect(html).not.toContain("data-message-id");
    expect(html).not.toContain("data-load-older");
    expect(html).toMatch(/<textarea[^>]*maxLength="4000"/i);
    expect(html).toContain('placeholder="Napiši poruku …"');
    const german = render({}, "de");
    expect(german).toContain("Schreiben Sie uns die erste Nachricht");
    if (process.env.WRITE_CHAT_HTML) {
      fs.mkdirSync(process.env.WRITE_CHAT_HTML, { recursive: true });
      fs.writeFileSync(path.join(process.env.WRITE_CHAT_HTML, "chat-leer.html"), html, "utf8");
    }
  });

  it("Verlauf: älteste oben, Tagestrenner, Uhrzeit in Montenegro-Zeit, Name bei ApexStack", () => {
    const html = render({ initialMessages: CONVERSATION, initialReadUpTo: "1001" });
    const order = [...html.matchAll(/data-message-id="(\d+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["1001", "1002", "5000", "5001"]);
    expect(html).toContain("13. nov");
    expect(html).toContain("Juče");
    expect(html).toContain("Danas");
    expect(html.indexOf("13. nov")).toBeLessThan(html.indexOf("Juče"));
    expect(html.indexOf("Juče")).toBeLessThan(html.indexOf("Danas"));
    expect(html).toContain(">11:05<"); // 10:05 UTC
    expect(html).toContain(">09:30<");
    expect(html).toContain("Leo");
    expect(html).toContain("Početak razgovora");
    // eigene rechts, ApexStack links
    expect(html).toMatch(/data-message-id="1001" data-from="customer"[^>]*class="[^"]*items-end/);
    expect(html).toMatch(/data-message-id="1002" data-from="apexstack"[^>]*class="[^"]*items-start/);
  });

  it("Gelesen-Anzeige: bis readUpTo gelesen, danach nur gesendet", () => {
    const html = render({ initialMessages: CONVERSATION, initialReadUpTo: "1001" });
    expect(html).toMatch(/data-message-id="1001" data-from="customer" data-status="read"/);
    expect(html).toMatch(/data-message-id="5000" data-from="customer" data-status="sent"/);
    expect(html).not.toMatch(/data-message-id="1002"[^>]*data-status/);
    const all = render({ initialMessages: CONVERSATION, initialReadUpTo: "5000" });
    expect(all).toMatch(/data-message-id="5000" data-from="customer" data-status="read"/);
  });

  it("ungelesen: Marke „neu“ vor der ersten ungelesenen Nachricht", () => {
    const html = render({ initialMessages: CONVERSATION, initialUnread: 1 });
    expect(html.indexOf("data-unread-marker")).toBeGreaterThan(html.indexOf('data-message-id="5000"'));
    expect(html.indexOf("data-unread-marker")).toBeLessThan(html.indexOf('data-message-id="5001"'));
    expect(html).toMatch(/data-message-id="5001" data-from="apexstack" data-unread=""/);
    expect(render({ initialMessages: CONVERSATION })).not.toContain("data-unread-marker");
  });

  it("mehr als eine Seite: Knopf „ältere laden“ statt „Anfang“", () => {
    const html = render({ initialMessages: CONVERSATION, initialHasMore: true });
    expect(html).toContain("data-load-older");
    expect(html).toContain("Učitaj starije poruke");
    expect(html).not.toContain("Početak razgovora");
  });

  it("Anhang: Download-Link auf die feste Adresse, Größe lesbar", () => {
    const html = render({ initialMessages: CONVERSATION });
    expect(html).toContain('href="/api/files/f0000000-0000-4000-8000-000000000002/download"');
    expect(html).toContain('download="logo.svg"');
    expect(html).toContain("2,4 MB");
    // eine Kennung, die keine ist, wird nie zu einer Adresse
    const odd = render({
      initialMessages: [msg("1", "apexstack", "2026-11-15T08:00:00.000Z", "", { attachments: [{ fileId: "../../etc/passwd", name: "x.pdf", sizeBytes: 1, mime: "application/pdf" }] })],
    });
    expect(odd).not.toContain("/api/files/");
    expect(odd).toContain("x.pdf");
  });

  it("Text bleibt Text: Markup wird maskiert, nur http(s) wird ein Link", () => {
    const html = render({
      initialMessages: [
        msg("1", "apexstack", "2026-11-15T08:00:00.000Z", '<script>alert(1)</script> <img src=x onerror=alert(2)> javascript:alert(3) https://test.example/a?b="c"'),
        msg("2", "customer", "2026-11-15T08:01:00.000Z", "prvi red\ndrugi red"),
      ],
    });
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toMatch(/<img[^>]*onerror/);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain('href="javascript:');
    const links = [...html.matchAll(/<a href="([^"]+)" target="_blank" rel="noopener noreferrer"/g)].map((m) => m[1]);
    expect(links).toEqual(["https://test.example/a?b="]);
    expect(html).toContain("prvi red\ndrugi red");
    expect(html).toContain("whitespace-pre-wrap");
  });
});
