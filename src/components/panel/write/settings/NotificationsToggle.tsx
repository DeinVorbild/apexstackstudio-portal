"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { setNotificationsAction } from "@/app/(panel)/podesavanja/actions";
import { blockWhilePending } from "@/components/form/FormParts";
import type { NotificationsState } from "./state";

/**
 * Schalter „E-Mail, wenn eine Antwort kommt“. Ein Formular mit einem Knopf: geht auch ohne
 * JavaScript, und der Stand, der angezeigt wird, ist immer der gespeicherte.
 */
export function NotificationsToggle({ initial }: { initial: boolean }) {
  const t = useTranslations("settings.notifications");
  const labelId = useId();
  const stateId = useId();
  const start: NotificationsState = { status: "idle", value: initial, attempt: 0 };
  const [state, action, pending] = useActionState(setNotificationsAction, start);
  // während des Speicherns schon den gewünschten Stand zeigen
  const shown = pending ? !state.value : state.value;

  return (
    <form action={action} onSubmit={blockWhilePending(pending)}>
      <input type="hidden" name="enabled" value={state.value ? "0" : "1"} />
      <div className="flex items-center justify-between gap-4 rounded-site-tile bg-site-ink-3 px-4 py-3">
        <div className="min-w-0">
          <p id={labelId} className="text-[1rem] font-semibold leading-snug text-site-fg-1">
            {t("label")}
          </p>
          <p id={stateId} className="text-site-small text-site-fg-2">
            {shown ? t("on") : t("off")}
          </p>
        </div>
        <button
          type="submit"
          role="switch"
          aria-checked={shown}
          aria-labelledby={labelId}
          aria-describedby={stateId}
          aria-disabled={pending || undefined}
          data-notifications-switch=""
          className={`relative inline-flex h-11 w-[68px] shrink-0 items-center rounded-full p-[5px] transition-colors duration-200 ${
            shown ? "bg-site-fg-1" : "bg-site-deco"
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-[34px] w-[34px] rounded-full bg-site-ink-2 shadow-[0_1px_3px_rgb(21_18_15/0.3)] transition-transform duration-200 ${
              shown ? "translate-x-6" : "translate-x-0"
            }`}
          />
        </button>
      </div>
      <div role="status">
        {!pending && state.status === "saved" ? (
          <p className="mt-3 text-site-small font-medium text-site-fg-2">{state.value ? t("savedOn") : t("savedOff")}</p>
        ) : null}
        {!pending && state.status === "error" ? (
          <p className="mt-3 text-site-small font-medium text-site-danger">{t("failed")}</p>
        ) : null}
      </div>
    </form>
  );
}
