import { Suspense } from "react";
import { notFound } from "next/navigation";
import HashSeoulScreen from "@/components/hash-seoul/hash-seoul-screen";
import { isSupportedLocale } from "@/i18n";

type SeoulRouteProps = {
  params: Promise<{ locale: string }>;
};

/** Hash Seoul full screen, opened from the voice tab's card (owner, 2026-12-15). */
export default async function SeoulRoute({ params }: SeoulRouteProps) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  return (
    <Suspense fallback={<main className="fixed inset-0 bg-[#0b1638]" />}>
      <HashSeoulScreen locale={locale} />
    </Suspense>
  );
}
