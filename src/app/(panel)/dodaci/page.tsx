import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowDown, Download, FolderOpen, Gift, Inbox } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { Link } from "@/components/Link";
import { StateCard } from "@/components/panel/StateCard";
import { AddonRequestForm, type AddonProject } from "@/components/panel/write/addons/AddonRequestForm";
import { isAddonCode, projectKind } from "@/components/panel/write/addons/catalog";
import { RequestSteps, requestStep } from "@/components/panel/write/addons/RequestSteps";
import { WithdrawRequest } from "@/components/panel/write/addons/WithdrawRequest";
import { WorkBanner, WorkChip, workState } from "@/components/panel/write/addons/WorkState";
import { AcceptOffer } from "@/components/panel/write/billing/AcceptOffer";
import { offerText } from "@/components/panel/write/billing/offer-text";
import { OfferText } from "@/components/panel/write/billing/OfferText";
import { FileGlyph } from "@/components/panel/write/FileGlyph";
import { NoticeArea } from "@/components/panel/write/Notice";
import { PageHeader, SectionTitle } from "@/components/panel/write/PageHeader";
import { isDocumentNumber, isId, isRequestId } from "@/components/panel/write/rules";
import { TicketReply } from "@/components/panel/write/tickets/TicketReply";
import { TicketThread } from "@/components/panel/write/tickets/TicketThread";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { dayToDate, timestampToDate } from "@/lib/format";
import type { PortalOffer, PortalRequest, RequestStatus } from "@/server/cc/types";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("addons") };
}

const STATUS_TONE: Record<RequestStatus, "accent" | "dark" | undefined> = {
  sent: undefined,
  offered: "accent",
  accepted: "dark",
  declined: undefined,
  closed: undefined,
};

/**
 * Dodaci i izmjene: Der Kunde wählt im Katalog, was er zu seinem Projekt dazu haben oder geändert
 * haben möchte, beschreibt es kurz und hängt eigene Bilder an. ApexStack antwortet mit einem
 * Angebot; angenommen wird es gleich hier in der Karte der Anfrage. Die Rechnung entsteht danach,
 * sobald ApexStack sie bestätigt hat, und liegt dann unter „Ponude i računi“ – bis dahin steht die
 * Anfrage auf „angenommen“ ohne Rechnung. Im Katalog stehen bewusst keine Preise.
 *
 * Kostenlos („Poklon“): Schenkt ApexStack das Angebot, steht statt des Betrags „Besplatno“ (mit dem
 * durchgestrichenen regulären Wert, wenn es einen gibt), der Knopf heißt „Prihvati poklon“, und
 * nach der Annahme gibt es keinen Schritt „Račun“. Hat ApexStack die Anfrage ohne Angebot
 * kostenlos angenommen, steht sie gleich auf „angenommen“.
 *
 * Text zum Angebot: Schreibt ApexStack dazu, was gemacht wird und warum es so viel kostet, steht
 * das in der Karte über dem Betrag („Šta radimo“) – nicht erst im PDF.
 *
 * Arbeitsstand: Setzt ApexStack eine angenommene Anfrage auf „in Arbeit“, steht das oben im
 * Abzeichen („U radu“) und als bewegtes Feld in der Karte; ist sie fertig, steht dort „Završeno“.
 * Bei kostenlosen Anfragen ist die Arbeit zugleich der letzte Schritt der Leiste (statt „Račun“):
 * Sie springt auf „Završeno“, sobald ApexStack die Anfrage als fertig markiert.
 *
 * Texte des Kunden und die Antwort von ApexStack sind reiner Text.
 */
export default async function AddonsPage() {
  const { user, panel, me } = await requireSection("addons");
  const t = await getTranslations("addons");
  const home = await getTranslations("home");
  const write = await getTranslations("writeCommon");
  const format = await getFormatter();

  if (!me.ok) {
    return (
      <div>
        <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />
        <div className="mt-9">
          <Unavailable href="/dodaci" />
        </div>
      </div>
    );
  }

  const features = me.data.features;
  const projects: AddonProject[] = me.data.projects.map((p) => ({ id: p.id, name: p.name, kind: projectKind(p.type) }));

  // Angebote nur, wenn der Kunde den Bereich hat – daraus kommen Betrag und „gültig bis“ zur Anfrage
  const [requests, offers] = await Promise.all([
    load(() => panel.getRequests()),
    features.offers ? load(() => panel.getOffers()) : null,
  ]);
  const offerByNumber = new Map<string, PortalOffer>(offers?.ok ? offers.data.items.map((o) => [o.number, o]) : []);
  const waiting = requests.ok ? requests.data.items.filter((r) => r.status === "offered").length : 0;

  const money = (cents: number, currency: string) => {
    try {
      return format.number(cents / 100, { style: "currency", currency });
    } catch {
      // unbekanntes Währungskürzel: Zahl und Kürzel nebeneinander
      return `${format.number(cents / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
    }
  };
  const day = (value: string | null) => {
    const date = value ? dayToDate(value) : null;
    return date ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
  };
  const moment = (value: string) => {
    const date = timestampToDate(value);
    return date ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric" }) : "";
  };
  // Titel in der Sprache, die der Kunde gerade sieht; unbekannte Kennungen behalten ihren gespeicherten Titel
  const titleOf = (item: { code: string; title: string }) => (isAddonCode(item.code) ? t(`catalog.${item.code}.title`) : item.title);
  // kostenlos: Geschenk-Angebot oder von ApexStack ohne Angebot kostenlos angenommen
  const isGift = (request: PortalRequest) =>
    request.gift || (request.offerNumber ? offerByNumber.get(request.offerNumber)?.gift === true : false);
  const billingLink = (chunks: ReactNode) => (
    <Link href="/ponude-i-racuni" className="site-prose-link">
      {chunks}
    </Link>
  );

  const Outcome = ({ request, title }: { request: PortalRequest; title: string }) => {
    const offer = request.offerNumber ? offerByNumber.get(request.offerNumber) : undefined;

    if (request.status === "sent") {
      return (
        <div className="mt-6 flex flex-col gap-4 border-t border-site-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-site-small text-site-fg-2">{t("list.state.sent")}</p>
          {isRequestId(request.id) ? <WithdrawRequest id={request.id} title={title} /> : null}
        </div>
      );
    }

    if (request.status === "offered") {
      const numberOk = offer !== undefined && isDocumentNumber(offer.number);
      if (!offer || !numberOk) {
        return (
          <p className="mt-6 border-t border-site-line pt-5 text-site-small text-site-fg-2">
            {request.offerNumber
              ? t.rich("list.offer.elsewhere", { number: request.offerNumber, link: billingLink })
              : t("list.state.offered")}
          </p>
        );
      }
      const amount = money(offer.totalCents, offer.currency);
      const valid = day(offer.validUntil);
      const gift = isGift(request);
      const value = gift && typeof offer.valueCents === "number" && offer.valueCents > 0 ? money(offer.valueCents, offer.currency) : null;
      // was gemacht wird und warum es so viel kostet – steht ganz da, bevor der Kunde annimmt
      const description = offerText(offer.description);
      return (
        <div className="mt-6 border-t border-site-line pt-5" data-request-offer={offer.number}>
          <p className="text-site-small text-site-fg-2">{t(gift ? "list.state.offeredGift" : "list.state.offered")}</p>
          {description ? (
            <div className="mt-4">
              <OfferText text={description} open />
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
            <div className="min-w-0">
              <p className="site-label">{t(gift ? "list.offer.giftLabel" : "list.offer.label", { number: offer.number })}</p>
              {gift ? (
                <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-site-stat tabular-nums text-site-fg-1" data-gift-price="">
                  {value ? (
                    <>
                      <span className="sr-only">{t("list.offer.regularValue", { amount: value })}</span>
                      <s aria-hidden="true" className="text-site-fg-3">
                        {value}
                      </s>
                    </>
                  ) : null}
                  <span>{t("list.offer.free")}</span>
                </p>
              ) : (
                <p className="mt-2 text-site-stat tabular-nums text-site-fg-1">{amount}</p>
              )}
              {valid ? (
                <p className="mt-2 text-site-small font-semibold text-site-fg-1">{t("list.offer.validUntil", { date: valid })}</p>
              ) : null}
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <a
                href={`/api/offers/${encodeURIComponent(offer.number)}/pdf`}
                download
                className={buttonClasses("secondary", "md")}
              >
                <Download aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                {t("list.offer.pdf")}
              </a>
              {offer.status === "sent" ? <AcceptOffer number={offer.number} amount={amount} gift={gift} /> : null}
            </div>
          </div>
        </div>
      );
    }

    if (request.status === "accepted" && isGift(request)) {
      // kostenlos: keine Rechnung, weder jetzt noch später
      return (
        <p className="mt-6 border-t border-site-line pt-5 text-site-small text-site-fg-2" data-request-free="">
          {t(request.offerNumber ? "list.state.acceptedGift" : "list.state.acceptedFree")}
        </p>
      );
    }

    if (request.status === "accepted") {
      const invoice = request.invoiceNumber && isDocumentNumber(request.invoiceNumber) ? request.invoiceNumber : null;
      return (
        <div className="mt-6 flex flex-col gap-4 border-t border-site-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-site-small text-site-fg-2">
            {invoice
              ? t.rich("list.state.acceptedInvoice", { number: invoice, link: billingLink })
              : t.rich("list.state.accepted", { link: billingLink })}
          </p>
          {invoice && features.invoices ? (
            <a
              href={`/api/invoices/${encodeURIComponent(invoice)}/pdf`}
              download
              className={buttonClasses("secondary", "md", "w-full shrink-0 sm:w-auto")}
              data-request-invoice={invoice}
            >
              <Download aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
              {t("list.invoicePdf")}
            </a>
          ) : null}
        </div>
      );
    }

    return (
      <p className="mt-6 border-t border-site-line pt-5 text-site-small text-site-fg-2">
        {t(request.status === "declined" ? "list.state.declined" : "list.state.closed")}
      </p>
    );
  };

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")}>
        {waiting > 0 ? (
          <a
            href="#tvoji-zahtjevi"
            className="mt-5 inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full bg-site-peach px-4 py-2 text-site-small font-semibold text-site-accent-text transition-colors duration-200 hover:text-site-fg-1"
          >
            <span className="site-dot" aria-hidden="true" />
            <span className="min-w-0">
              {t("offerWaiting", { count: waiting })} · {t("offerWaitingLink")}
            </span>
            <ArrowDown aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
          </a>
        ) : null}
      </PageHeader>

      <div className="mt-8">
        <NoticeArea
          before={
            projects.length > 0 ? (
              <div className="mb-10">
                <AddonRequestForm projects={projects} />
              </div>
            ) : (
              <div className="mb-10 max-w-[720px]">
                <StateCard icon={FolderOpen} title={home("empty.title")} text={home("empty.text")} />
              </div>
            )
          }
        >
          <section id="tvoji-zahtjevi" aria-labelledby="tvoji-zahtjevi-naslov">
            <SectionTitle
              id="tvoji-zahtjevi-naslov"
              aside={requests.ok && requests.data.items.length > 0 ? t("list.count", { count: requests.data.items.length }) : undefined}
            >
              {t("list.title")}
            </SectionTitle>
            <div className="mt-4">
              {!requests.ok ? (
                <Unavailable href="/dodaci" />
              ) : requests.data.items.length === 0 ? (
                <div className="max-w-[720px]">
                  <StateCard icon={Inbox} title={t("list.empty.title")} text={t("list.empty.text")} />
                </div>
              ) : (
                <ul className="grid grid-cols-1 gap-4">
                  {requests.data.items.map((request) => {
                    const title = request.items.map(titleOf).join(", ");
                    const gift = isGift(request);
                    const step = requestStep(request.status, Boolean(request.invoiceNumber), gift, Boolean(request.offerNumber), request.work);
                    const work = workState(request.status, request.work);
                    const files = request.files.filter((f) => isId(f.fileId));
                    return (
                      <li key={request.id} data-request={request.id} data-status={request.status} data-work={work ?? undefined} className="site-card p-5 sm:p-7">
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                          <div className="min-w-0">
                            <p className="site-label break-words">
                              {request.project}
                              {request.ref ? <span data-request-ref=""> · {request.ref}</span> : null}
                            </p>
                            <h3 className="mt-2 text-[1.1875rem] font-semibold leading-snug tracking-[-0.01em] text-site-fg-1 [overflow-wrap:anywhere]">
                              {title}
                            </h3>
                            <p className="mt-1.5 text-site-small text-site-fg-3 [overflow-wrap:anywhere]">
                              {t("list.sentBy", { date: moment(request.createdAt), name: request.createdBy })}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {gift && (request.status === "offered" || request.status === "accepted") ? (
                              <span className="site-chip" data-gift="">
                                <Gift aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
                                {t(request.offerNumber ? "list.gift" : "list.free")}
                              </span>
                            ) : null}
                            {work ? (
                              <WorkChip state={work} />
                            ) : (
                              <span className="site-chip" data-tone={STATUS_TONE[request.status]}>
                                {t(`list.status.${request.status}`)}
                              </span>
                            )}
                          </div>
                        </div>

                        {step ? (
                          <div className="mt-6">
                            <RequestSteps steps={step.steps} current={step.current} finished={step.finished} waiting={step.waiting} />
                          </div>
                        ) : null}

                        {work ? (
                          <div className="mt-5">
                            <WorkBanner state={work} />
                          </div>
                        ) : null}

                        {request.note ? (
                          <div className="mt-5 rounded-site-tile bg-site-ink-3 p-4">
                            <p className="site-label">{t("list.note")}</p>
                            <p className="mt-1.5 whitespace-pre-line text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere]">
                              {request.note}
                            </p>
                          </div>
                        ) : null}

                        {files.length > 0 ? (
                          <div className="mt-4">
                            <p className="site-label">{t("list.files")}</p>
                            <ul className="mt-2 flex flex-wrap gap-2">
                              {files.map((file) => (
                                <li key={file.fileId} className="min-w-0 max-w-full">
                                  <a
                                    href={`/api/files/${encodeURIComponent(file.fileId)}/download`}
                                    download={file.name}
                                    aria-label={write("downloadNamed", { name: file.name })}
                                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[14px] bg-site-ink-3 px-3 py-2 text-site-small font-semibold text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)] transition-colors duration-200 hover:bg-site-ink-1"
                                  >
                                    <FileGlyph name={file.name} className="h-[18px] w-[18px] text-site-fg-2" />
                                    <span className="min-w-0 break-all">{file.name}</span>
                                    <Download aria-hidden="true" className="h-4 w-4 shrink-0 text-site-fg-2" strokeWidth={2} />
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {request.reply ? (
                          <div className="mt-4 rounded-site-tile bg-site-peach p-4">
                            <p className="site-label text-site-accent-text">{t("list.reply")}</p>
                            <p className="mt-1.5 whitespace-pre-line text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere]">
                              {request.reply}
                            </p>
                          </div>
                        ) : null}

                        {request.messages.length > 0 || (request.canMessage && isRequestId(request.id)) ? (
                          <div className="mt-5 border-t border-site-line pt-5">
                            <p className="site-label">{write("conversation.title")}</p>
                            <TicketThread messages={request.messages} />
                            {request.canMessage && isRequestId(request.id) ? <TicketReply kind="request" id={request.id} /> : null}
                          </div>
                        ) : null}

                        <Outcome request={request} title={title} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </NoticeArea>
      </div>
    </div>
  );
}
