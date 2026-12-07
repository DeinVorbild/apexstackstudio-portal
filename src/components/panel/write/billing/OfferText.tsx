"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { isLongOfferText } from "./offer-text";

/**
 * Text von ApexStack zum Angebot („Šta radimo“): was gemacht wird und warum es so viel kostet.
 * Reiner Text mit Zeilenumbrüchen. Ein langer Text zeigt zuerst nur den Anfang – außer das Angebot
 * wartet auf die Antwort des Kunden (`open`): Dann steht er ganz da, bevor der Kunde annimmt.
 * Steht auf „Ponude i računi“ und in der Karte einer Anfrage unter „Dodaci“.
 */
export function OfferText({ text, open: startOpen = false }: { text: string; open?: boolean }) {
  const t = useTranslations("billing.offer");
  const id = useId();
  const long = isLongOfferText(text);
  const [open, setOpen] = useState(startOpen || !long);
  return (
    <div className="rounded-site-tile bg-site-ink-3 p-4" data-offer-text="">
      <p className="site-label">{t("textLabel")}</p>
      <p
        id={id}
        className={`mt-1.5 whitespace-pre-line text-[1rem] leading-normal text-site-fg-1 [overflow-wrap:anywhere] ${open ? "" : "line-clamp-6"}`}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((now) => !now)}
          className="-mb-1 mt-2 inline-flex min-h-11 items-center gap-1.5 text-site-small font-semibold text-site-accent-text"
          data-offer-text-toggle=""
        >
          {open ? t("textLess") : t("textMore")}
          <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={2} />
        </button>
      ) : null}
    </div>
  );
}
