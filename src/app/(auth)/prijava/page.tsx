import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/AuthCard";
import { LoginForm, type LoginNotice } from "@/components/auth/LoginForm";
import { getSessionUser } from "@/server/request";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

const NOTICES: Record<string, LoginNotice> = {
  odjava: "loggedOut",
  lozinka: "passwordChanged",
  iskljucen: "accessOff",
  sesija: "sessionEnded",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ stanje?: string | string[] }> }) {
  if (await getSessionUser()) redirect("/");
  const t = await getTranslations("login");
  const { stanje } = await searchParams;
  const notice = typeof stanje === "string" ? (NOTICES[stanje] ?? null) : null;
  return (
    <AuthCard title={t("title")} lead={t("lead")} footer={<p>{t("invited")}</p>}>
      <LoginForm notice={notice} />
    </AuthCard>
  );
}
