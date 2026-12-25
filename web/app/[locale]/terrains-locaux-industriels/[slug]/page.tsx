import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { CallNowButton } from "@/components/CallNowButton";
import { getPublicRealEstateListingBySlug } from "@/lib/realEstateStore";
import { buildAlternates, absoluteUrl } from "@/lib/seo";
import { buildWhatsAppLink } from "@/config/site.config";
import { MessageCircle, Warehouse } from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const listing = await getPublicRealEstateListingBySlug(slug);
  if (!listing) return {};
  const t = await getTranslations({ locale, namespace: "realEstate" });
  const title = `${listing.title} — ${t(`kindLabels.${listing.kind}`)}`;
  const description = listing.description ? listing.description.slice(0, 155) : t("seoDescription");

  return {
    title,
    description,
    alternates: buildAlternates(`/terrains-locaux-industriels/${slug}`, locale),
    openGraph: {
      title,
      description,
      ...(listing.photos.length > 0 ? { images: [{ url: listing.photos[0] }] } : {}),
    },
  };
}

export default async function RealEstateDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const listing = await getPublicRealEstateListingBySlug(slug);
  if (!listing) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const waMessage = t("realEstate.whatsappRequest", { title: listing.title });

  const specRows: [string, string | undefined][] = [
    [t("realEstate.fields.wilaya"), listing.wilaya],
    [t("realEstate.fields.commune"), listing.commune],
    [t("realEstate.fields.surface"), listing.surface ? `${listing.surface} m²` : undefined],
    [
      t("realEstate.fields.price"),
      listing.priceOnRequest || !listing.price
        ? t("realEstate.fields.priceOnRequest")
        : `${listing.price.toLocaleString("fr-FR")} DA`,
    ],
  ];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: listing.title,
          description: listing.description || t("realEstate.seoDescription"),
          ...(listing.photos.length > 0 ? { image: listing.photos } : {}),
          offers: {
            "@type": "Offer",
            priceCurrency: "DZD",
            ...(listing.price && !listing.priceOnRequest ? { price: listing.price } : {}),
            availability: listing.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            businessFunction:
              listing.activity === "location" ? "http://purl.org/goodrelations/v1#LeaseOut" : "http://purl.org/goodrelations/v1#Sell",
            url: absoluteUrl(`/terrains-locaux-industriels/${slug}`, locale),
          },
        }}
      />

      <Breadcrumbs
        locale={locale}
        items={[
          { label: t("nav.home"), href: "/" },
          { label: t("realEstate.eyebrow"), href: "/terrains-locaux-industriels" },
          { label: listing.title },
        ]}
      />

      <section className="py-10 md:py-14">
        <Container>
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Badge tone="accent">{t(`realEstate.kindLabels.${listing.kind}`)}</Badge>
                <Badge tone="neutral">{t(`realEstate.activityLabels.${listing.activity}`)}</Badge>
                {listing.isDemo && <Badge tone="neutral">{t("demoDataBadge")}</Badge>}
              </div>

              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--color-ink)] md:text-3xl">
                {listing.title}
              </h1>

              {listing.photos.length > 0 ? (
                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {listing.photos.map((url, i) => (
                    // eslint-disable-next-line @next/next/no-img-element -- photos live on a user-configured Cloudinary domain, unknown at build time
                    <img
                      key={url}
                      src={url}
                      alt={`${listing.title} — photo ${i + 1}`}
                      loading={i === 0 ? "eager" : "lazy"}
                      className="aspect-square rounded-lg border border-[var(--color-border)] object-cover"
                    />
                  ))}
                </div>
              ) : (
                <div className="mt-8 flex aspect-video items-center justify-center rounded-lg bg-[var(--color-surface-2)] text-[var(--color-text-muted)]">
                  <Warehouse size={48} strokeWidth={1.25} />
                </div>
              )}

              {listing.videoUrl && (
                <div className="mt-8">
                  <video
                    src={listing.videoUrl}
                    controls
                    className="aspect-video w-full rounded-lg border border-[var(--color-border)] bg-black"
                  />
                </div>
              )}

              {listing.description && (
                <>
                  <h2 className="mt-10 mb-3 text-sm font-bold uppercase tracking-wide text-[var(--color-ink)]">
                    {t("realEstate.fields.description")}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--color-text)]">{listing.description}</p>
                </>
              )}
            </div>

            <div className="lg:col-span-2">
              <div className="sticky top-24 flex flex-col gap-6">
                <div className="overflow-hidden rounded-xl border border-[var(--color-border)]">
                  <dl className="divide-y divide-[var(--color-border)]">
                    {specRows
                      .filter(([, value]) => Boolean(value))
                      .map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-4 px-5 py-2.5 text-sm">
                          <dt className="text-[var(--color-text-muted)]">{label}</dt>
                          <dd className="text-end font-medium text-[var(--color-ink)]">{value}</dd>
                        </div>
                      ))}
                  </dl>
                </div>

                <div className="flex flex-col gap-2">
                  <Button href={buildWhatsAppLink(waMessage)} external variant="whatsapp" icon={<MessageCircle size={17} />}>
                    {t("cta.whatsapp")}
                  </Button>
                  <CallNowButton />
                </div>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
