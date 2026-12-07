import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChatView } from "@/components/panel/write/chat/ChatView";
import { mergeMessages, newestId } from "@/components/panel/write/chat-model";
import { PageHeader } from "@/components/panel/write/PageHeader";
import { CHAT_PAGE_SIZE } from "@/components/panel/write/rules";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { publicMessage } from "@/server/api-write";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("messages") };
}

/**
 * Poruke: ein Gespräch je Kunde mit ApexStack. Der Server liefert die letzten 50 Nachrichten und
 * den Gelesen-Stand; alles Weitere (Neues abholen, senden, ältere laden) macht der Baustein im
 * Browser über die Route-Handler unter /api/chat.
 */
export default async function MessagesPage() {
  const { user, panel, me } = await requireSection("messages");
  const t = await getTranslations("chat");

  const chat = await load(() => panel.getChat(undefined, CHAT_PAGE_SIZE));
  if (!chat.ok) {
    return (
      <div>
        <PageHeader eyebrow={user.customerName} title={t("title")} />
        <div className="mt-6">
          <Unavailable href="/poruke" />
        </div>
      </div>
    );
  }

  // älteste zuerst – so arbeitet die Ansicht
  const messages = mergeMessages([], chat.data.items.map(publicMessage));
  // Ungelesen-Zahl und Gelesen-Stand kommen aus „Neues nach der jüngsten Nachricht“. Scheitert das,
  // beginnt der Chat ohne sie und holt sie beim ersten Abholen nach.
  const state = await load(() => panel.getChatUpdates(newestId(messages)));
  const extra = state.ok ? state.data.items.map(publicMessage) : [];

  return (
    <ChatView
      eyebrow={user.customerName}
      initialMessages={extra.length ? mergeMessages(messages, extra) : messages}
      initialHasMore={chat.data.hasMore}
      initialUnread={state.ok ? state.data.unread : 0}
      initialReadUpTo={state.ok ? state.data.readUpTo : null}
      userName={user.name}
      now={Date.now()}
      canAttach={me.ok ? me.data.features.files || me.data.features.chat : true}
    />
  );
}
