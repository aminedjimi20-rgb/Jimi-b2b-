import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { buildAlternates } from "@/lib/seo";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { EmptyState } from "@/components/EmptyState";
import { RealEstateCard } from "@/components/RealEstateCard";
import { getPublicRealEstateListings } from "@/lib/realEstateStore";
import { buildWhatsAppLink } from "@/config/site.config";
import { Warehouse } from "lucide-react";
import { Reveal, stagger } from "@/components/motion/Reveal";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "realEstate" });
  return {
    title: t("seoTitle"),
    description: t("seoDescription"),
    alternates: buildAlternates("/terrains-locaux-industriels", locale),
  };
}

export default async function RealEstateListPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("realEstate");
  const tn = await getTranslations("nav");
  const tw = await getTranslations("whatsappMessages");
  const tc = await getTranslations("cta");
  const listings = await getPublicRealEstateListings();

  return (
    <>
      <Breadcrumbs locale={locale} items={[{ label: tn("home"), href: "/" }, { label: t("eyebrow") }]} />
      <PageHeader eyebrow={t("eyebrow")} title={t("pageTitle")} subtitle={t("pageSubtitle")} />
      <section className="py-12 md:py-16">
        <Container>
          {listings.length === 0 ? (
            <EmptyState
              icon={Warehouse}
              title={t("emptyTitle")}
              subtitle={t("emptySubtitle")}
              whatsappHref={buildWhatsAppLink(tw("generalContact"))}
              whatsappLabel={tc("whatsapp")}
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {listings.map((listing, i) => (
                <Reveal key={listing.id} variant="scale" delay={stagger(i)}>
                  <RealEstateCard listing={listing} />
                </Reveal>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
