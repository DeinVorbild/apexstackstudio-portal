import type { Metadata } from "next";
import { Link } from "@/components/Link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/AuthCard";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { buttonClasses } from "@/components/Button";
import { invitationForRequest } from "@/server/request";
import { UsedInviteScene } from "@/components/auth/UsedInviteScene";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("register");
  return { title: t("title") };
}

/**
 * Registrierung über den Einladungslink (…/registracija?t=<token>). Die Einladung wird auf dem
 * Server geprüft; Kunde und E-Mail-Adresse kommen aus der Einladung, nicht aus dem Formular.
 */
export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const t = await getTranslations("register");
  const format = await getFormatter();
  const params = await searchParams;
  const token = typeof params.t === "string" ? params.t : "";
  const check = token ? await invitationForRequest(token) : ({ ok: false, reason: "invalid" } as const);

  if (!check.ok) {
    if (check.reason === "used") {
      return (
        <AuthCard
          title={t("used.title")}
          lead={t("used.text")}
          footer={<p>{t("used.contact")}</p>}
        >
          <UsedInviteScene stamp={t("used.stamp")} ticket={t("used.ticket")} />
          <Link href="/prijava" className={buttonClasses("primary", "lg", "mt-6 w-full")}>
            {t("used.login")}
          </Link>
          <p className="mt-4 text-center text-site-small">
            <Link href="/lozinka/zaboravljena" className="site-prose-link">
              {t("used.forgot")}
            </Link>
          </p>
        </AuthCard>
      );
    }
    if (check.reason === "invalid") {
      return (
        <AuthCard
          title={t("invalid.title")}
          lead={t("invalid.text")}
          footer={
            <p>
              {t("invalid.hasAccount")}{" "}
              <Link href="/prijava" className="site-prose-link">
                {t("invalid.login")}
              </Link>
            </p>
          }
        >
          <p className="rounded-site-tile bg-site-ink-3 p-5 text-site-body text-site-fg-1">{t("invalid.contact")}</p>
        </AuthCard>
      );
    }
    const key = check.reason === "rate_limited" ? "rateLimited" : "unavailable";
    return (
      <AuthCard title={t(`${key}.title`)} lead={t(`${key}.text`)}>
        <a href={`/registracija?t=${encodeURIComponent(token)}`} className={buttonClasses("primary", "lg", "w-full")}>
          {t(`${key}.retry`)}
        </a>
      </AuthCard>
    );
  }

  const { invitation } = check;
  // kurzer Monatsname: in allen drei Sprachen ohne Beugung richtig („29. nov 2026.“)
  const expires = format.dateTime(new Date(invitation.expiresAt), { day: "numeric", month: "short", year: "numeric" });
  return (
    <AuthCard
      title={t("title")}
      lead={t.rich("lead", {
        customer: invitation.customer.name,
        b: (chunks) => <strong className="font-semibold text-site-fg-1">{chunks}</strong>,
      })}
      footer={<p>{t("expires", { date: expires })}</p>}
    >
      <RegisterForm token={token} email={invitation.email} name={invitation.name ?? ""} />
    </AuthCard>
  );
}
