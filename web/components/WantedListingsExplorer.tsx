"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { OfferForm } from "@/components/forms/OfferForm";
import type { WantedListing, WantedCategory } from "@/lib/wantedListingsStore";
import { normalize } from "@/lib/catalogSearch";
import {
  Factory,
  Cog,
  Box,
  Warehouse,
  MoreHorizontal,
  MapPin,
  Search,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  SearchX,
  X,
  ChevronLeft,
  ChevronRight,
  PlayCircle,
  Expand,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type MediaItem = { type: "photo" | "video"; url: string };

function mediaOf(listing: WantedListing): MediaItem[] {
  const items: MediaItem[] = (listing.photos ?? []).map((url) => ({ type: "photo", url }));
  if (listing.videoUrl) items.push({ type: "video", url: listing.videoUrl });
  return items;
}

/** Visionneuse plein écran pour les photos/vidéo d'une recherche — ouverte
 *  en cliquant la miniature de la carte. Navigation au clavier (flèches,
 *  Échap) en plus des boutons, et le défilement de la page est bloqué tant
 *  qu'elle est ouverte. */
function MediaLightbox({
  items,
  index,
  title,
  onIndexChange,
  onClose,
}: {
  items: MediaItem[];
  index: number;
  title: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onIndexChange((index - 1 + items.length) % items.length);
      if (e.key === "ArrowRight") onIndexChange((index + 1) % items.length);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [index, items.length, onIndexChange, onClose]);

  const current = items[index];
  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex items-center justify-between text-white">
        <p className="truncate pe-4 text-sm font-semibold">{title}</p>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-full p-2 hover:bg-white/10"
          aria-label="Fermer"
        >
          <X size={22} />
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => onIndexChange((index - 1 + items.length) % items.length)}
            className="absolute start-0 z-10 rounded-full bg-black/40 p-2 text-white hover:bg-black/60"
            aria-label="Précédent"
          >
            <ChevronLeft size={28} />
          </button>
        )}

        {current.type === "photo" ? (
          // eslint-disable-next-line @next/next/no-img-element -- visionneuse plein écran, image Cloudinary externe
          <img src={current.url} alt={title} className="max-h-[85vh] max-w-full object-contain" />
        ) : (
          <video src={current.url} controls autoPlay className="max-h-[85vh] max-w-full" />
        )}

        {items.length > 1 && (
          <button
            type="button"
            onClick={() => onIndexChange((index + 1) % items.length)}
            className="absolute end-0 z-10 rounded-full bg-black/40 p-2 text-white hover:bg-black/60"
            aria-label="Suivant"
          >
            <ChevronRight size={28} />
          </button>
        )}
      </div>

      {items.length > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-3" onClick={(e) => e.stopPropagation()}>
          {items.map((item, i) => (
            <button
              key={`${item.type}-${item.url}`}
              type="button"
              onClick={() => onIndexChange(i)}
              className={`h-2.5 w-2.5 rounded-full transition-colors ${i === index ? "bg-white" : "bg-white/30"}`}
              aria-label={`Média ${i + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Explorateur de la page /recherches, même pattern que PartsExplorer
 * (components/PartsExplorer.tsx) : catégories en haut (repliables une fois
 * "Toutes" sélectionné), recherche texte, grille/liste — remplace l'ancienne
 * liste à plat sans filtre ni recherche.
 */

const CATEGORY_ICONS: Record<WantedCategory, LucideIcon> = {
  machine: Factory,
  piece: Cog,
  moule: Box,
  immobilier: Warehouse,
  autre: MoreHorizontal,
};

const ALL_CATEGORIES: WantedCategory[] = ["machine", "piece", "moule", "immobilier", "autre"];

function searchHaystack(listing: WantedListing): string {
  return normalize([listing.title, listing.description, listing.wilaya ?? ""].join(" "));
}

function ListingCard({
  listing,
  activityLabel,
  onOpenMedia,
}: {
  listing: WantedListing;
  activityLabel: string;
  onOpenMedia: (startIndex: number) => void;
}) {
  const Icon = CATEGORY_ICONS[listing.category];
  const media = mediaOf(listing);
  const hasVideo = Boolean(listing.videoUrl);
  const coverPhoto = listing.photos?.[0];

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
      {media.length > 0 ? (
        <button
          type="button"
          onClick={() => onOpenMedia(0)}
          className="group relative block h-48 w-full"
          aria-label={`Agrandir les photos${hasVideo ? " et la vidéo" : ""} de ${listing.title}`}
        >
          {coverPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- photo Cloudinary illustrant une recherche, affichée telle quelle
            <img src={coverPhoto} alt={listing.title} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-[var(--color-ink)] text-white">
              <PlayCircle size={36} />
            </span>
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/30">
            <Expand
              size={28}
              className="text-white opacity-0 drop-shadow transition-opacity group-hover:opacity-100"
            />
          </span>
          {hasVideo && (
            <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-bold text-white">
              <PlayCircle size={13} /> Vidéo
            </span>
          )}
          {media.length > 1 && (
            <span className="absolute bottom-2 start-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">
              1/{media.length}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          disabled
          className="flex h-48 w-full items-center justify-center bg-[var(--color-surface-2)] text-slate-300"
        >
          <Icon size={36} />
        </button>
      )}

      <div className="p-5">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-[var(--color-ink)]">
          {listing.title}
          {listing.activity === "location" && (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
              {activityLabel}
            </span>
          )}
        </h3>
        {listing.wilaya && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
            <MapPin size={11} /> {listing.wilaya}
          </p>
        )}
        {listing.description && (
          <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--color-text)]">{listing.description}</p>
        )}
        {listing.photos && listing.photos.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {listing.photos.slice(1).map((url, i) => (
              <button key={url} type="button" onClick={() => onOpenMedia(i + 1)} className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- photo Cloudinary illustrant une recherche */}
                <img
                  src={url}
                  alt={`${listing.title} ${i + 2}`}
                  className="h-12 w-12 rounded-md border border-[var(--color-border)] object-cover"
                />
              </button>
            ))}
          </div>
        )}

        <div className="mt-4 border-t border-[var(--color-border)] pt-4">
          <OfferForm wantedListingId={listing.id} wantedTitle={listing.title} />
        </div>
      </div>
    </div>
  );
}

export function WantedListingsExplorer({ listings }: { listings: WantedListing[] }) {
  const t = useTranslations();
  const tActivity = useTranslations("activity");
  const [activeCategory, setActiveCategory] = useState<WantedCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [collapsed, setCollapsed] = useState<Set<WantedCategory>>(new Set());
  const [lightbox, setLightbox] = useState<{ listing: WantedListing; index: number } | null>(null);

  const countByCategory = useMemo(() => {
    const counts = new Map<WantedCategory, number>();
    for (const listing of listings) counts.set(listing.category, (counts.get(listing.category) ?? 0) + 1);
    return counts;
  }, [listings]);

  const presentCategories = ALL_CATEGORIES.filter((category) => (countByCategory.get(category) ?? 0) > 0);
  // Quand l'appelant a déjà filtré les annonces à une seule catégorie (ex.
  // la section "Recherché" de /terrains-locaux-industriels, qui ne passe que
  // category === "immobilier"), la barre de catégories n'apporte rien —
  // seule "Toutes" et cette unique catégorie seraient affichées.
  const showCategoryBar = presentCategories.length > 1;

  const searchResults = useMemo(() => {
    const query = normalize(search);
    if (!query) return null;
    return listings.filter((listing) => searchHaystack(listing).includes(query));
  }, [listings, search]);

  function toggleCollapsed(category: WantedCategory) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }

  function listingsOf(category: WantedCategory): WantedListing[] {
    return listings.filter((listing) => listing.category === category);
  }

  function renderListings(items: WantedListing[]) {
    const activityLabel = tActivity("location");
    return (
      <div className={view === "grid" ? "grid grid-cols-1 gap-5 sm:grid-cols-2" : "flex flex-col gap-4"}>
        {items.map((listing) => (
          <ListingCard
            key={listing.id}
            listing={listing}
            activityLabel={activityLabel}
            onOpenMedia={(index) => setLightbox({ listing, index })}
          />
        ))}
      </div>
    );
  }

  const noSearchResults = searchResults !== null && searchResults.length === 0;

  return (
    <div>
      {showCategoryBar && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              activeCategory === "all"
                ? "bg-[var(--color-ink)] text-white"
                : "bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-slate-200"
            }`}
          >
            {t("wanted.allCategories")} ({listings.length})
          </button>
          {ALL_CATEGORIES.map((category) => {
            const Icon = CATEGORY_ICONS[category];
            const count = countByCategory.get(category) ?? 0;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                disabled={count === 0}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  activeCategory === category
                    ? "bg-[var(--color-ink)] text-white"
                    : "bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-slate-200"
                }`}
              >
                <Icon size={14} /> {t(`wanted.categories.${category}`)} ({count})
              </button>
            );
          })}
        </div>
      )}

      <div className={`${showCategoryBar ? "mt-5" : ""} flex flex-wrap items-center justify-between gap-3`}>
        <div className="relative w-full max-w-lg flex-1">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("wanted.searchPlaceholder")}
            className="admin-input w-full ps-9"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView("grid")}
            aria-pressed={view === "grid"}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors ${
              view === "grid"
                ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-white"
                : "border-[var(--color-border)] bg-white text-[var(--color-text-muted)] hover:border-[var(--color-accent)]"
            }`}
          >
            <LayoutGrid size={15} /> {t("wanted.viewGrid")}
          </button>
          <button
            type="button"
            onClick={() => setView("list")}
            aria-pressed={view === "list"}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors ${
              view === "list"
                ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-white"
                : "border-[var(--color-border)] bg-white text-[var(--color-text-muted)] hover:border-[var(--color-accent)]"
            }`}
          >
            <List size={15} /> {t("wanted.viewList")}
          </button>
        </div>
      </div>

      <div className="mt-6">
        {noSearchResults ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--color-border)] bg-white py-16 text-center">
            <SearchX size={32} className="text-slate-300" />
            <p className="max-w-md text-sm text-[var(--color-text-muted)]">{t("wanted.noSearchResults")}</p>
          </div>
        ) : searchResults !== null ? (
          renderListings(searchResults)
        ) : activeCategory !== "all" ? (
          renderListings(listingsOf(activeCategory))
        ) : (
          <div className="flex flex-col gap-3">
            {presentCategories.map((category) => {
              const items = listingsOf(category);
              const isCollapsed = collapsed.has(category);
              const Icon = CATEGORY_ICONS[category];
              return (
                <div key={category} className="rounded-xl border border-[var(--color-border)] bg-white">
                  <button
                    type="button"
                    onClick={() => toggleCollapsed(category)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left"
                    aria-expanded={!isCollapsed}
                  >
                    <span className="flex items-center gap-2 font-bold text-[var(--color-ink)]">
                      <Icon size={16} className="text-[var(--color-accent)]" />
                      {t(`wanted.categories.${category}`)}
                      <span className="rounded-full bg-[var(--color-surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--color-text-muted)]">
                        {items.length}
                      </span>
                    </span>
                    {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                  </button>
                  {!isCollapsed && <div className="border-t border-[var(--color-border)] p-4">{renderListings(items)}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {lightbox && (
        <MediaLightbox
          items={mediaOf(lightbox.listing)}
          index={lightbox.index}
          title={lightbox.listing.title}
          onIndexChange={(index) => setLightbox({ listing: lightbox.listing, index })}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
