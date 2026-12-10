import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { RealEstateListing } from "@/lib/realEstateStore";
import { MapPin, Ruler } from "lucide-react";

/** Carte publique d'un bien "Terrains et locaux industriels" — jamais
 *  affichée pour un bien non disponible (voir getPublicRealEstateListings,
 *  qui filtre déjà statut "published" + disponible avant d'atteindre ce
 *  composant). */
export function RealEstateCard({ listing }: { listing: RealEstateListing }) {
  const t = useTranslations("realEstate");

  return (
    <Link
      href={`/terrains-locaux-industriels/${listing.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-white transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--color-surface-2)]">
        {listing.photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={listing.photos[0]}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--color-text-muted)]">
            <Ruler size={28} />
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-[var(--color-ink)]/90 px-2.5 py-1 text-[11px] font-bold text-white">
          {t(`activityLabels.${listing.activity}`)}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-accent)]">
          {t(`kindLabels.${listing.kind}`)}
        </span>
        <h3 className="text-sm font-bold text-[var(--color-ink)]">{listing.title}</h3>
        <p className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
          <MapPin size={12} /> {[listing.wilaya, listing.commune].filter(Boolean).join(", ")}
        </p>
        {listing.surface && (
          <p className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
            <Ruler size={12} /> {listing.surface} m²
          </p>
        )}
        <p className="mt-auto pt-2 text-sm font-bold text-[var(--color-ink)]">
          {listing.priceOnRequest || !listing.price
            ? t("fields.priceOnRequest")
            : `${listing.price.toLocaleString("fr-FR")} DA`}
        </p>
      </div>
    </Link>
  );
}
