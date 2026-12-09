import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { buildAlternates } from "@/lib/seo";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { PartsExplorer } from "@/components/PartsExplorer";
import { getPublicParts } from "@/lib/data";
import { buildWhatsAppLink } from "@/config/site.config";
import { Cog } from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pieces" });
  return {
    title: t("seoTitle"),
    description: t("seoDescription"),
    alternates: buildAlternates("/pieces-industrielles", locale),
  };
}

export default async function PiecesIndustriellesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pieces");
  const tw = await getTranslations("whatsappMessages");
  const tc = await getTranslations("cta");
  const parts = await getPublicParts();

  return (
    <>
      <PageHeader eyebrow={t("eyebrow")} title={t("pageTitle")} subtitle={t("pageSubtitle")} />
      <section className="py-12 md:py-16">
        <Container>
          {parts.length === 0 ? (
            <EmptyState
              icon={Cog}
              title={t("emptyCategory.title")}
              subtitle={t("emptyCategory.subtitle")}
              whatsappHref={buildWhatsAppLink(tw("generalContact"))}
              whatsappLabel={tc("whatsapp")}
            />
          ) : (
            <PartsExplorer parts={parts} />
          )}
        </Container>
      </section>
    </>
  );
}
