import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/Badge";
import { MachineArt } from "@/components/MachineArt";
import { optimizeCloudinaryUrl } from "@/lib/cloudinary";
import type { MachineStatus } from "@/lib/types";
import type { PublicMachine } from "@/lib/data";
import { MapPin, Gauge, Calendar, Video, ArrowRight } from "lucide-react";

/** Cartes affichées en grille (jusqu'à 4 colonnes) — une largeur de livraison
 *  Cloudinary de 600px couvre confortablement la vignette la plus grande
 *  (y compris en 2x sur écran rétina) sans télécharger la photo en pleine
 *  résolution d'origine. */
const CARD_IMAGE_WIDTH = 600;
/** Nombre de cartes en tête de liste considérées "au-dessus de la ligne de
 *  flottaison" (1ère rangée + marge) — chargées immédiatement (eager) pour
 *  ne jamais retarder un éventuel LCP ; le reste passe en lazy loading. */
const EAGER_CARD_COUNT = 4;

const statusTone: Record<MachineStatus, "success" | "danger" | "warning" | "accent"> = {
  published: "success",
  sold: "danger",
  reserved: "warning",
  draft: "accent",
  pending: "accent",
  rejected: "danger",
};

export function MachineCard({
  machine,
  index = 0,
  layout = "grid",
}: {
  machine: PublicMachine;
  index?: number;
  layout?: "grid" | "list";
}) {
  const t = useTranslations();

  const photo =
    machine.photos && machine.photos.length > 0 ? (
      // eslint-disable-next-line @next/next/no-img-element -- photos live on a user-configured Cloudinary domain, unknown at build time
      <img
        src={optimizeCloudinaryUrl(machine.photos[0], CARD_IMAGE_WIDTH)}
        alt={`${machine.brand} ${machine.model}`}
        loading={index < EAGER_CARD_COUNT ? "eager" : "lazy"}
        className="card-media h-full w-full object-cover"
      />
    ) : (
      <MachineArt seed={index} className="card-media h-full w-full object-cover" />
    );

  const badges = (
    <>
      <Badge tone={statusTone[machine.status]}>{t(`badges.${machine.status}`)}</Badge>
      {machine.activity === "location" && <Badge tone="accent">{t("activity.location")}</Badge>}
      {machine.isPromo && <Badge tone="warning">{t("badges.promo")}</Badge>}
      {machine.isDemo && (
        <Badge tone="neutral" className="bg-white/90 text-slate-700 ring-white/50">
          {t("demoDataBadge")}
        </Badge>
      )}
    </>
  );

  const specs = (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-[var(--color-text-muted)]">
      <span className="inline-flex items-center gap-1.5">
        <Gauge size={14} /> {machine.tonnage} T
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Calendar size={14} /> {machine.year}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <MapPin size={14} /> {machine.wilaya}
      </span>
    </div>
  );

  const price = machine.priceOnRequest || !machine.price
    ? t("machines.priceOnRequest")
    : `${machine.price.toLocaleString("fr-FR")} DA`;

  if (layout === "list") {
    return (
      <Link
        href={`/machines/${machine.slug}`}
        className="card-motion group flex h-full flex-row overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-sm"
      >
        <div className="relative w-28 shrink-0 overflow-hidden bg-[var(--color-ink)] sm:w-56">
          {photo}
          <div className="absolute inset-x-1.5 top-1.5 flex flex-wrap items-center gap-1 sm:inset-x-3 sm:top-3 sm:gap-2 [&_span]:px-1.5 [&_span]:py-0.5 [&_span]:text-[10px] sm:[&_span]:px-2.5 sm:[&_span]:py-1 sm:[&_span]:text-xs">
            {badges}
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between gap-2 p-3 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-accent)]">
              {machine.brand}
            </p>
            <h3 className="mt-0.5 text-base font-bold text-[var(--color-ink)] sm:text-lg">{machine.model}</h3>
            <div className="mt-1 hidden sm:block">{specs}</div>
          </div>

          <div className="flex shrink-0 flex-col gap-2 border-t border-[var(--color-border)] pt-2 sm:w-52 sm:items-end sm:gap-1.5 sm:border-t-0 sm:border-s sm:ps-6 sm:pt-0 sm:text-end">
            <span className="font-bold text-[var(--color-ink)]">{price}</span>
            <span className="text-sm font-semibold text-[var(--color-accent)] group-hover:underline">
              {t("cta.viewDetails")}
            </span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={`/machines/${machine.slug}`}
      className="card-motion group flex h-full flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-sm"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-[var(--color-ink)]">
        {photo}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/35 to-transparent" />
        <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-2">{badges}</div>
        {machine.videoUrl && (
          <div className="absolute inset-x-3 bottom-3 flex">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
              <Video size={13} />
              {t("machines.videoBadge")}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-accent)]">
            {machine.brand}
          </p>
          <h3 className="mt-0.5 text-lg font-bold text-[var(--color-ink)]">{machine.model}</h3>
        </div>

        {specs}

        <div className="mt-auto flex items-center justify-between border-t border-[var(--color-border)] pt-3">
          <span className="font-bold text-[var(--color-ink)]">{price}</span>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--color-accent)]">
            {t("cta.viewDetails")}
            <ArrowRight size={14} className="transition-transform duration-300 rtl:rotate-180 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
          </span>
        </div>
      </div>
    </Link>
  );
}
