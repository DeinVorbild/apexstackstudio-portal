"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";

export interface NoticeMessage {
  tone: "success" | "info" | "error";
  text: string;
}

const NoticeContext = createContext<(message: NoticeMessage | null) => void>(() => undefined);

/** Meldung nach einer Aktion setzen (Angebot angenommen, Freigabe erteilt, schon beantwortet …). */
export function useNotice(): (message: NoticeMessage | null) => void {
  return useContext(NoticeContext);
}

/**
 * Hält die Meldung zu den Aktionen eines Abschnitts und zeigt sie über dessen Inhalt. Der Inhalt
 * selbst kommt vom Server und wird nach einer Aktion neu geladen – die Meldung bleibt stehen.
 * Sie bekommt den Fokus: Der Knopf, der sie ausgelöst hat, ist danach oft nicht mehr da, und
 * Vorleseprogramme lesen sie sofort vor.
 *
 * `before` steht über der Meldung, gehört aber zum selben Abschnitt und kann sie setzen – z. B.
 * das Formular in „Dodaci“: Die Meldung erscheint darunter, direkt über der Liste, in der die neue
 * Anfrage steht.
 */
export function NoticeArea({ children, before }: { children: ReactNode; before?: ReactNode }) {
  const t = useTranslations("writeCommon");
  const [message, setMessage] = useState<NoticeMessage | null>(null);
  const [serial, setSerial] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const show = useCallback((next: NoticeMessage | null) => {
    setMessage(next);
    if (next) setSerial((n) => n + 1);
  }, []);

  useEffect(() => {
    if (serial > 0) ref.current?.focus();
  }, [serial]);

  const value = useMemo(() => show, [show]);

  return (
    <NoticeContext.Provider value={value}>
      {before}
      {message ? (
        <div
          ref={ref}
          tabIndex={-1}
          role={message.tone === "error" ? "alert" : "status"}
          data-notice={message.tone}
          className="site-alert mb-4 items-center"
          data-tone={message.tone === "error" ? undefined : "info"}
        >
          {message.tone === "error" ? (
            <CircleAlert aria-hidden="true" strokeWidth={2} />
          ) : (
            <CircleCheck aria-hidden="true" strokeWidth={2} />
          )}
          <span className="min-w-0 flex-1">{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label={t("close")}
            className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-site-fg-2 hover:text-site-fg-1"
          >
            <X aria-hidden="true" className="mt-0 h-4 w-4 text-site-fg-2" strokeWidth={2} />
          </button>
        </div>
      ) : null}
      {children}
    </NoticeContext.Provider>
  );
}
