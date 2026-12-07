import type { Metadata } from "next";
import { Link } from "@/components/Link";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/AuthCard";
import { ResetForm } from "@/components/auth/ResetForm";
import { buttonClasses } from "@/components/Button";
import { isResetTokenValid } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reset");
  return { title: t("title") };
}

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const t = await getTranslations("reset");
  const common = await getTranslations("common");
  const params = await searchParams;
  const token = typeof params.t === "string" ? params.t : "";
  const backToLogin = (
    <Link href="/prijava" className="site-prose-link">
      {common("backToLogin")}
    </Link>
  );

  if (!isResetTokenValid(token)) {
    return (
      <AuthCard title={t("invalid.title")} lead={t("invalid.text")} footer={backToLogin}>
        <Link href="/lozinka/zaboravljena" className={buttonClasses("primary", "lg", "w-full")}>
          {t("invalid.again")}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("title")} lead={t("lead")} footer={backToLogin}>
      <ResetForm token={token} />
    </AuthCard>
  );
}
