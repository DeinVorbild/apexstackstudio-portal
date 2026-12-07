import type { Metadata } from "next";
import { MailX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StateCard } from "@/components/panel/StateCard";
import { MailView } from "@/components/panel/mail/MailView";
import { PageHeader } from "@/components/panel/write/PageHeader";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("mail") };
}

/**
 * E-pošta: die Postfächer des Kunden auf seiner Domain (bei mc-host24). Lesen, antworten, senden –
 * über das Control Center, das sich per IMAP/SMTP anmeldet. Das Panel sieht weder Server noch Passwort.
 */
export default async function MailPage() {
  const { user, panel } = await requireSection("mail");
  const t = await getTranslations("email");
  const mailboxes = await load(() => panel.getMailboxes());

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />
      <div className="mt-8">
        {!mailboxes.ok ? (
          <Unavailable href="/e-posta" />
        ) : mailboxes.data.items.length === 0 ? (
          <div className="max-w-[720px]">
            <StateCard icon={MailX} title={t("empty.title")} text={t("empty.text")} />
          </div>
        ) : (
          <MailView mailboxes={mailboxes.data.items} />
        )}
      </div>
    </div>
  );
}
