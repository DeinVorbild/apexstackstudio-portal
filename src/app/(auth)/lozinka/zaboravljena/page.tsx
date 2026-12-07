import type { Metadata } from "next";
import { Link } from "@/components/Link";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/AuthCard";
import { ForgotForm } from "@/components/auth/ForgotForm";
import { RESET_TTL_MS } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("forgot");
  return { title: t("title") };
}

export default async function ForgotPage() {
  const t = await getTranslations("forgot");
  const common = await getTranslations("common");
  return (
    <AuthCard
      title={t("title")}
      lead={t("lead")}
      footer={
        <Link href="/prijava" className="site-prose-link">
          {common("backToLogin")}
        </Link>
      }
    >
      <ForgotForm minutes={RESET_TTL_MS / 60_000} />
    </AuthCard>
  );
}
