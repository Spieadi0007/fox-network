import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarCheck, Euro, MapPinned, Smartphone } from "lucide-react";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { Container } from "@/components/container";
import { alternates } from "@/lib/metadata";
import type { Locale } from "@/i18n/routing";
import { TechnicianForm } from "./technician-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta.technicians" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates("/technicians", locale),
  };
}

const PERKS = [
  { key: "nearby", icon: MapPinned },
  { key: "pay", icon: Euro },
  { key: "schedule", icon: CalendarCheck },
  { key: "app", icon: Smartphone },
] as const;

export default async function TechniciansPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("technicians");

  return (
    <>
      <Navbar />
      <main className="relative overflow-hidden pb-24 pt-28 sm:pt-32">
        <div className="mesh-gradient pointer-events-none absolute inset-0" />
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-50" />

        <Container className="relative grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28">
            <span className="font-mono text-xs font-medium uppercase tracking-widest text-brand">
              {t("eyebrow")}
            </span>
            <h1 className="mt-4 text-balance font-[family-name:var(--font-heading)] text-4xl font-bold tracking-[-0.03em] text-stone-900 sm:text-5xl">
              {t("title")}
            </h1>
            <p className="mt-5 max-w-lg text-pretty text-base leading-relaxed text-stone-500 sm:text-lg">
              {t("subtitle")}
            </p>

            <ul className="mt-10 grid gap-5 sm:grid-cols-2">
              {PERKS.map(({ key, icon: Icon }) => (
                <li key={key} className="flex gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-200/80 bg-white shadow-sm">
                    <Icon className="h-[18px] w-[18px] text-brand" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-900">{t(`perks.${key}.title`)}</p>
                    <p className="mt-1 text-sm leading-relaxed text-stone-500">{t(`perks.${key}.body`)}</p>
                  </div>
                </li>
              ))}
            </ul>

            <p className="mt-10 text-sm text-stone-400">{t("footnote")}</p>
          </div>

          <TechnicianForm />
        </Container>
      </main>
      <Footer />
    </>
  );
}
