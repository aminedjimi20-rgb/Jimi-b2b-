import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { buildAlternates } from "@/lib/seo";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { EmptyState } from "@/components/EmptyState";
import { RealEstateExplorer } from "@/components/RealEstateExplorer";
import { WantedListingsExplorer } from "@/components/WantedListingsExplorer";
import { Link } from "@/i18n/navigation";
import { getPublicRealEstateListings } from "@/lib/realEstateStore";
import { getPublicWantedListings } from "@/lib/wantedListingsStore";
import { buildWhatsAppLink } from "@/config/site.config";
import { Warehouse, Tag, Key, Megaphone } from "lucide-react";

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
  const [listings, wantedListings] = await Promise.all([
    getPublicRealEstateListings(),
    getPublicWantedListings(),
  ]);
  const wantedRealEstate = wantedListings.filter((listing) => listing.category === "immobilier");

  return (
    <>
      <Breadcrumbs locale={locale} items={[{ label: tn("home"), href: "/" }, { label: t("eyebrow") }]} />
      <PageHeader eyebrow={t("eyebrow")} title={t("pageTitle")} subtitle={t("pageSubtitle")} />

      <section className="py-8">
        <Container>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Link
              href="/vendre-equipement?type=immobilier"
              className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5 shadow-sm transition-all hover:-translate-y-1 hover:border-[var(--color-accent)] hover:shadow-lg"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--color-ink)] text-white">
                <Tag size={20} />
              </span>
              <span>
                <span className="block text-sm font-bold text-[var(--color-ink)]">
                  {t("explorer.ctaSellTitle")}
                </span>
                <span className="block text-xs text-[var(--color-text-muted)]">{t("explorer.ctaSellSubtitle")}</span>
              </span>
            </Link>
            <Link
              href="/vendre-equipement?type=immobilier"
              className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5 shadow-sm transition-all hover:-translate-y-1 hover:border-[var(--color-accent)] hover:shadow-lg"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--color-ink)] text-white">
                <Key size={20} />
              </span>
              <span>
                <span className="block text-sm font-bold text-[var(--color-ink)]">
                  {t("explorer.ctaRentTitle")}
                </span>
                <span className="block text-xs text-[var(--color-text-muted)]">{t("explorer.ctaRentSubtitle")}</span>
              </span>
            </Link>
            <Link
              href="/acheter?type=immobilier"
              className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5 shadow-sm transition-all hover:-translate-y-1 hover:border-[var(--color-accent)] hover:shadow-lg"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--color-ink)] text-white">
                <Megaphone size={20} />
              </span>
              <span>
                <span className="block text-sm font-bold text-[var(--color-ink)]">
                  {t("explorer.ctaSearchTitle")}
                </span>
                <span className="block text-xs text-[var(--color-text-muted)]">{t("explorer.ctaSearchSubtitle")}</span>
              </span>
            </Link>
          </div>
        </Container>
      </section>

      <section className="pb-12 md:pb-16">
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
            <RealEstateExplorer listings={listings} />
          )}
        </Container>
      </section>

      {wantedRealEstate.length > 0 && (
        <section className="border-t border-[var(--color-border)] py-12 md:py-16">
          <Container>
            <h2 className="mb-6 text-xl font-extrabold text-[var(--color-ink)]">{t("explorer.wantedSectionTitle")}</h2>
            <WantedListingsExplorer listings={wantedRealEstate} />
          </Container>
        </section>
      )}
    </>
  );
}
