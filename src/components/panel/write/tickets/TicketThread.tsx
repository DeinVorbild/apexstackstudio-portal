import { getFormatter, getTranslations } from "next-intl/server";
import { timestampToDate } from "@/lib/format";
import type { TicketMessage } from "@/server/cc/types";

/**
 * Gespräch zu einem Ticket (Fassung 12), serverseitig gerendert: der Faden aus ApexStack-Antworten
 * und Kunden-Antworten, älteste zuerst. Kunde rechts (dunkel), ApexStack links (hell) mit Namen.
 * ApexStack ist immer der automatische Assistent bzw. das Team, nie „Leo“ persönlich.
 * Reiner Text – keine Links werden geöffnet, nichts wird ausgeführt.
 */
export async function TicketThread({ messages }: { messages: TicketMessage[] }) {
  if (messages.length === 0) return null;
  const common = await getTranslations("writeCommon");
  const format = await getFormatter();
  const moment = (value: string) => {
    const date = timestampToDate(value);
    return date ? format.dateTime(date, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  };

  return (
    <ul className="mt-2 flex flex-col gap-2.5" data-ticket-thread="">
      {messages.map((message) => {
        const own = message.from === "customer";
        return (
          <li
            key={message.id}
            data-message-id={message.id}
            data-from={message.from}
            className={`flex flex-col ${own ? "items-end" : "items-start"}`}
          >
            <p className={`mb-1 px-1 text-site-caption font-semibold ${own ? "text-site-fg-2" : "text-site-fg-2"}`}>
              {own ? message.authorName : common("apexstack")}
            </p>
            <div
              className={`max-w-[min(90%,560px)] rounded-[18px] px-3.5 py-2.5 ${
                own
                  ? "rounded-br-[6px] bg-site-fg-1 text-site-ink-0"
                  : "rounded-bl-[6px] bg-site-ink-1 text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)]"
              }`}
            >
              <p className="whitespace-pre-wrap text-[1rem] leading-[1.42] [overflow-wrap:anywhere]">{message.text}</p>
              <p className={`mt-1 text-right text-[0.6875rem] leading-none tabular-nums ${own ? "text-site-ink-0/70" : "text-site-fg-3"}`}>
                <time dateTime={message.at}>{moment(message.at)}</time>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
