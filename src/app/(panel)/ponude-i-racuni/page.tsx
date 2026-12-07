import type { Metadata } from "next";
import { Download, Gift, ReceiptText } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { Link } from "@/components/Link";
import { StateCard } from "@/components/panel/StateCard";
import { AcceptOffer } from "@/components/panel/write/billing/AcceptOffer";
import { offerText } from "@/components/panel/write/billing/offer-text";
import { OfferText } from "@/components/panel/write/billing/OfferText";
import { NoticeArea } from "@/components/panel/write/Notice";
import { PageHeader, SectionTitle } from "@/components/panel/write/PageHeader";
import { isDocumentNumber } from "@/components/panel/write/rules";
import { Unavailable } from "@/components/panel/write/Unavailable";
import { dayToDate, timestampToDate } from "@/lib/format";
import type { PortalInvoice, PortalOffer } from "@/server/cc/types";
import { load } from "@/server/load";
import { requireSection } from "@/server/panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("billing") };
}

const OFFER_TONE: Record<PortalOffer["status"], "accent" | "dark" | undefined> = {
  sent: "accent",
  accepted: "dark",
  declined: undefined,
  expired: undefined,
};

const UNPAID: ReadonlySet<PortalInvoice["status"]> = new Set(["open", "partially_paid", "overdue"]);

/**
 * Ponude i računi: Angebote (Stand, Betrag, gültig bis, PDF, annehmen) und Rechnungen (Stand,
 * Betrag, bezahlt, fällig am, PDF). Geld kommt in Cent und wird in der Sprache des Kunden gezeigt.
 */
export default async function BillingPage() {
  const { user, panel, me } = await requireSection("billing");
  const t = await getTranslations("billing");
  const format = await getFormatter();

  // Ohne /me (Störung) beides versuchen – die Datenschicht liefert ohnehin nur, was es gibt.
  const features = me.ok ? me.data.features : null;
  const showOffers = features ? features.offers : true;
  const showInvoices = features ? features.invoices : true;
  const hasChat = features ? features.chat : false;

  const [offers, invoices] = await Promise.all([
    showOffers ? load(() => panel.getOffers()) : null,
    showInvoices ? load(() => panel.getInvoices()) : null,
  ]);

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
  const moment = (value: string | null) => {
    const date = value ? timestampToDate(value) : null;
    return date
      ? format.dateTime(date, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : null;
  };

  // Offene Beträge je Währung
  const unpaid = invoices?.ok ? invoices.data.items.filter((i) => UNPAID.has(i.status)) : [];
  const openByCurrency = new Map<string, number>();
  for (const invoice of unpaid) {
    openByCurrency.set(invoice.currency, (openByCurrency.get(invoice.currency) ?? 0) + invoice.totalCents - invoice.paidCents);
  }
  const overdueCount = unpaid.filter((i) => i.status === "overdue").length;

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />

      {offers ? (
        <section aria-labelledby="ponude" className="mt-9">
          <SectionTitle id="ponude">{t("offers.title")}</SectionTitle>
          <div className="mt-4">
            {!offers.ok ? (
              <Unavailable href="/ponude-i-racuni" />
            ) : (
              <NoticeArea>
                {offers.data.items.length === 0 ? (
                  <p className="site-card max-w-[720px] px-5 py-5 text-site-body text-site-fg-2 sm:px-7">{t("offers.empty")}</p>
                ) : (
                  <ul className="grid grid-cols-1 gap-4">
                    {offers.data.items.map((offer) => {
                      const amount = money(offer.totalCents, offer.currency);
                      const sent = day(offer.date);
                      const valid = day(offer.validUntil);
                      const accepted = moment(offer.acceptedAt);
                      const numberOk = isDocumentNumber(offer.number);
                      // Geschenk („Poklon“): kostet nichts, eine Rechnung kommt nie
                      const gift = offer.gift === true;
                      const value =
                        gift && typeof offer.valueCents === "number" && offer.valueCents > 0 ? money(offer.valueCents, offer.currency) : null;
                      // Text zum Angebot: offen ganz zu lesen, bei beantworteten Angeboten zuerst nur der Anfang
                      const description = offerText(offer.description);
                      return (
                        <li key={offer.number} data-offer={offer.number} data-status={offer.status} className="site-card p-5 sm:p-7">
                          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                            <div className="min-w-0">
                              <p className="site-label">{t("offer.label", { number: offer.number })}</p>
                              <h3 className="mt-2 break-words text-site-tile text-site-fg-1">
                                {offer.title ?? t("offer.untitled")}
                              </h3>
                              {offer.project ? (
                                <p className="mt-1 break-words text-site-small text-site-fg-2">{offer.project}</p>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {gift ? (
                                <span className="site-chip" data-gift="">
                                  <Gift aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
                                  {t("offer.gift")}
                                </span>
                              ) : null}
                              <span className="site-chip" data-tone={OFFER_TONE[offer.status]}>
                                {t(`offer.status.${offer.status}`)}
                              </span>
                            </div>
                          </div>

                          {description ? (
                            <div className="mt-5">
                              <OfferText text={description} open={offer.status === "sent"} />
                            </div>
                          ) : null}

                          <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 border-t border-site-line pt-5">
                            <div className="min-w-0">
                              {gift ? (
                                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-site-stat tabular-nums text-site-fg-1" data-gift-price="">
                                  {value ? (
                                    <>
                                      <span className="sr-only">{t("offer.regularValue", { amount: value })}</span>
                                      <s aria-hidden="true" className="text-site-fg-3">
                                        {value}
                                      </s>
                                    </>
                                  ) : null}
                                  <span>{t("offer.free")}</span>
                                </p>
                              ) : (
                                <p className="text-site-stat tabular-nums text-site-fg-1">{amount}</p>
                              )}
                              <p className="mt-2 flex flex-wrap gap-x-2 text-site-small text-site-fg-2">
                                {sent ? <span>{t("offer.sentOn", { date: sent })}</span> : null}
                                {sent && valid ? <span aria-hidden="true">·</span> : null}
                                {valid ? (
                                  <span className={offer.status === "sent" ? "font-semibold text-site-fg-1" : undefined}>
                                    {t("offer.validUntil", { date: valid })}
                                  </span>
                                ) : null}
                              </p>
                              {offer.status === "accepted" && offer.acceptedBy && accepted ? (
                                <p className="mt-1 text-site-small text-site-fg-2">
                                  {t("offer.acceptedBy", { name: offer.acceptedBy, date: accepted })}
                                </p>
                              ) : null}
                              {gift ? <p className="mt-1 text-site-small text-site-fg-2">{t("offer.giftNote")}</p> : null}
                            </div>
                            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                              {numberOk ? (
                                <a
                                  href={`/api/offers/${encodeURIComponent(offer.number)}/pdf`}
                                  download
                                  aria-label={t("pdfNamed", { name: t("offer.label", { number: offer.number }) })}
                                  className={buttonClasses("secondary", "md")}
                                >
                                  <Download aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                                  {t("pdf")}
                                </a>
                              ) : null}
                              {offer.status === "sent" && numberOk ? <AcceptOffer number={offer.number} amount={amount} gift={gift} /> : null}
                            </div>
                          </div>

                          {offer.status === "sent" && hasChat ? (
                            <p className="mt-5 text-site-small text-site-fg-2">
                              {t.rich("offer.question", {
                                link: (chunks) => (
                                  <Link href="/poruke" className="site-prose-link">
                                    {chunks}
                                  </Link>
                                ),
                              })}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </NoticeArea>
            )}
          </div>
        </section>
      ) : null}

      {invoices ? (
        <section aria-labelledby="racuni" className="mt-10">
          <SectionTitle id="racuni">{t("invoices.title")}</SectionTitle>
          <div className="mt-4">
            {!invoices.ok ? (
              <Unavailable href="/ponude-i-racuni" />
            ) : invoices.data.items.length === 0 ? (
              <div className="max-w-[720px]">
                <StateCard icon={ReceiptText} title={t("invoices.empty")} text={t("invoices.allPaid")} />
              </div>
            ) : (
              <>
                <div className="site-card flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-7">
                  {openByCurrency.size > 0 ? (
                    <>
                      <div>
                        <p className="site-label">{t("invoices.open")}</p>
                        <p className="mt-1 text-[1.75rem] font-bold leading-tight tracking-[-0.02em] tabular-nums text-site-fg-1 [font-family:var(--font-site-display)]">
                          {[...openByCurrency].map(([currency, cents]) => money(cents, currency)).join(" + ")}
                        </p>
                      </div>
                      <p className="flex flex-wrap items-center gap-x-2 text-site-small text-site-fg-2">
                        <span>{t("invoices.openCount", { count: unpaid.length })}</span>
                        {overdueCount > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-site-danger">
                              {t("invoices.overdueCount", { count: overdueCount })}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </>
                  ) : (
                    <p className="flex items-center gap-2 text-site-body font-medium text-site-fg-1">
                      <span className="site-dot" data-tone="quiet" aria-hidden="true" />
                      {t("invoices.allPaid")}
                    </p>
                  )}
                </div>

                <div className="site-card mt-4 overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="hidden grid-cols-[minmax(0,1.5fr)_116px_132px_minmax(0,1.1fr)_minmax(0,1fr)_44px] items-center gap-x-4 border-b border-site-line px-7 py-3 lg:grid"
                  >
                    <span className="site-label">{t("invoice.number")}</span>
                    <span className="site-label">{t("invoice.issued")}</span>
                    <span className="site-label">{t("invoice.due")}</span>
                    <span className="site-label">{t("invoice.state")}</span>
                    <span className="site-label text-right">{t("invoice.total")}</span>
                    <span />
                  </div>
                  <ul className="divide-y divide-site-line">
                    {invoices.data.items.map((invoice) => {
                      const total = money(invoice.totalCents, invoice.currency);
                      const issued = day(invoice.issueDate);
                      const due = day(invoice.dueDate);
                      const partly = invoice.status === "partially_paid" && invoice.paidCents > 0;
                      const label = t("invoice.label", { number: invoice.number });
                      return (
                        <li
                          key={invoice.number}
                          data-invoice={invoice.number}
                          data-status={invoice.status}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 sm:px-7 lg:grid-cols-[minmax(0,1.5fr)_116px_132px_minmax(0,1.1fr)_minmax(0,1fr)_44px]"
                        >
                          <div className="min-w-0">
                            <p className="break-words text-[1rem] font-semibold leading-snug text-site-fg-1">
                              <span className="sr-only">{t("invoice.number")}: </span>
                              {invoice.number}
                            </p>
                            {invoice.project ? (
                              <p className="break-words text-site-small text-site-fg-2">{invoice.project}</p>
                            ) : null}
                          </div>
                          <p className="col-span-2 row-start-2 flex flex-wrap gap-x-2 text-site-small text-site-fg-2 lg:contents">
                            <span className="lg:text-site-fg-1">
                              <span className="lg:sr-only">{t("invoice.issued")}: </span>
                              {issued}
                            </span>
                            <span aria-hidden="true" className="text-site-deco lg:hidden">
                              ·
                            </span>
                            <span className={invoice.status === "overdue" ? "font-semibold text-site-danger" : "lg:text-site-fg-1"}>
                              <span className="lg:sr-only">{t("invoice.due")}: </span>
                              {due}
                            </span>
                          </p>
                          <p className="col-start-1 row-start-3 lg:col-start-auto lg:row-start-auto">
                            <span className="sr-only">{t("invoice.state")}: </span>
                            <InvoiceChip status={invoice.status} label={t(`invoice.status.${invoice.status}`)} />
                          </p>
                          <div className="col-start-2 row-start-1 text-right lg:col-start-auto lg:row-start-auto">
                            <p
                              className={`whitespace-nowrap text-[1.0625rem] font-semibold tabular-nums ${
                                invoice.status === "cancelled" ? "text-site-fg-3 line-through" : "text-site-fg-1"
                              }`}
                            >
                              <span className="sr-only">{t("invoice.total")}: </span>
                              {total}
                            </p>
                            {partly ? (
                              <p className="text-site-small text-site-fg-2">
                                {t("invoice.paidOf", { paid: money(invoice.paidCents, invoice.currency), total })}
                              </p>
                            ) : null}
                          </div>
                          {isDocumentNumber(invoice.number) ? (
                            <a
                              href={`/api/invoices/${encodeURIComponent(invoice.number)}/pdf`}
                              download
                              aria-label={t("pdfNamed", { name: label })}
                              title={t("pdf")}
                              className="col-start-2 row-start-3 flex h-11 w-11 items-center justify-center justify-self-end rounded-full text-site-fg-1 transition-colors duration-200 hover:bg-site-fg-1 hover:text-site-ink-0 lg:col-start-auto lg:row-start-auto"
                            >
                              <Download aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
                            </a>
                          ) : (
                            <span />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function InvoiceChip({ status, label }: { status: PortalInvoice["status"]; label: string }) {
  if (status === "overdue") {
    return (
      <span className="site-chip bg-[color-mix(in_srgb,var(--color-site-danger)_10%,var(--color-site-ink-2))] text-site-danger shadow-none">
        {label}
      </span>
    );
  }
  const tone = status === "open" || status === "partially_paid" ? "accent" : status === "paid" ? "dark" : undefined;
  return (
    <span className="site-chip" data-tone={tone}>
      {label}
    </span>
  );
}
