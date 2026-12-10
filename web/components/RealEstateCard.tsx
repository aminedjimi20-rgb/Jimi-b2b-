import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { optimizeCloudinaryUrl } from "@/lib/cloudinary";
import type { RealEstateListing } from "@/lib/realEstateStore";
import { MapPin, Ruler, ArrowRight } from "lucide-react";

/** Carte publique d'un bien "Terrains et locaux industriels" — jamais
 *  affichée pour un bien non disponible (voir getPublicRealEstateListings,
 *  qui filtre déjà statut "published" + disponible avant d'atteindre ce
 *  composant). */
export function RealEstateCard({ listing }: { listing: RealEstateListing }) {
  const t = useTranslations("realEstate");

  return (
    <Link
      href={`/terrains-locaux-industriels/${listing.slug}`}
      className="card-motion group flex h-full flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-sm"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--color-surface-2)]">
        {listing.photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={optimizeCloudinaryUrl(listing.photos[0], 600)}
            alt={listing.title}
            loading="lazy"
            className="card-media h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--color-text-muted)]">
            <Ruler size={28} className="card-media" />
          </div>
        )}
        <span className="absolute start-3 top-3 rounded-full bg-[var(--color-ink)]/90 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
          {t(`activityLabels.${listing.activity}`)}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-accent)]">
          {t(`kindLabels.${listing.kind}`)}
        </span>
        <h3 className="text-base font-bold leading-snug text-[var(--color-ink)]">{listing.title}</h3>
        <p className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
          <MapPin size={12} /> {[listing.wilaya, listing.commune].filter(Boolean).join(", ")}
        </p>
        {listing.surface && (
          <p className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
            <Ruler size={12} /> {listing.surface} m²
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-3">
          <p className="font-bold text-[var(--color-ink)]">
            {listing.priceOnRequest || !listing.price
              ? t("fields.priceOnRequest")
              : `${listing.price.toLocaleString("fr-FR")} DA`}
          </p>
          <ArrowRight
            aria-hidden="true"
            size={16}
            className="shrink-0 text-[var(--color-accent)] transition-transform duration-300 rtl:rotate-180 group-hover:translate-x-1 rtl:group-hover:-translate-x-1"
          />
        </div>
      </div>
    </Link>
  );
}
