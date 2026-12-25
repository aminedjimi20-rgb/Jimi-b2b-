"use client";

import { useMemo, useState } from "react";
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
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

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

function ListingCard({ listing, activityLabel }: { listing: WantedListing; activityLabel: string }) {
  const Icon = CATEGORY_ICONS[listing.category];
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-white p-5">
      <div className="flex items-start gap-3">
        {listing.photos?.[0] ? (
          // eslint-disable-next-line @next/next/no-img-element -- photo Cloudinary illustrant une recherche, affichée telle quelle
          <img
            src={listing.photos[0]}
            alt={listing.title}
            className="h-10 w-10 shrink-0 rounded-lg border border-[var(--color-border)] object-cover"
          />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--color-ink)] text-white">
            <Icon size={18} />
          </span>
        )}
        <div className="min-w-0 flex-1">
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
            <div className="mt-2 flex flex-wrap gap-1.5">
              {listing.photos.slice(1).map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- photo Cloudinary illustrant une recherche
                <img
                  key={url}
                  src={url}
                  alt={`${listing.title} ${i + 2}`}
                  className="h-10 w-10 rounded-md border border-[var(--color-border)] object-cover"
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-4 border-t border-[var(--color-border)] pt-4">
        <OfferForm wantedListingId={listing.id} wantedTitle={listing.title} />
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

  const countByCategory = useMemo(() => {
    const counts = new Map<WantedCategory, number>();
    for (const listing of listings) counts.set(listing.category, (counts.get(listing.category) ?? 0) + 1);
    return counts;
  }, [listings]);

  const presentCategories = ALL_CATEGORIES.filter((category) => (countByCategory.get(category) ?? 0) > 0);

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
          <ListingCard key={listing.id} listing={listing} activityLabel={activityLabel} />
        ))}
      </div>
    );
  }

  const noSearchResults = searchResults !== null && searchResults.length === 0;

  return (
    <div>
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

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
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
    </div>
  );
}
