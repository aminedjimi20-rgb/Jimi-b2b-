"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { RealEstateCard } from "@/components/RealEstateCard";
import type { RealEstateListing, RealEstateKind, RealEstateActivity } from "@/lib/realEstateStore";
import { normalize } from "@/lib/catalogSearch";
import { wilayas } from "@/lib/wilayas";
import {
  MapPin,
  Factory,
  Warehouse,
  Building2,
  Wrench,
  MoreHorizontal,
  Search,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  SearchX,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * Explorateur de /terrains-locaux-industriels, même pattern que
 * PartsExplorer (components/PartsExplorer.tsx) : catégories (ici le type de
 * bien) en haut, repliables une fois "Tous les biens" sélectionné, filtre
 * vente/location, filtre wilaya, recherche texte, grille/liste — remplace
 * l'ancienne grille à plat sans aucun filtre.
 */

const KIND_ICONS: Record<RealEstateKind, LucideIcon> = {
  terrain: MapPin,
  usine: Factory,
  hangar: Warehouse,
  local: Building2,
  atelier: Wrench,
  autre: MoreHorizontal,
};

const ALL_KINDS: RealEstateKind[] = ["terrain", "usine", "hangar", "local", "atelier", "autre"];

function searchHaystack(listing: RealEstateListing): string {
  return normalize([listing.title, listing.description, listing.wilaya, listing.commune ?? ""].join(" "));
}

export function RealEstateExplorer({ listings }: { listings: RealEstateListing[] }) {
  const t = useTranslations();
  const [activeKind, setActiveKind] = useState<RealEstateKind | "all">("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [collapsed, setCollapsed] = useState<Set<RealEstateKind>>(new Set());
  const [activityFilter, setActivityFilter] = useState<RealEstateActivity | "">("");
  const [wilayaFilter, setWilayaFilter] = useState("");

  const filteredListings = useMemo(() => {
    return listings.filter((listing) => {
      if (activityFilter && listing.activity !== activityFilter) return false;
      if (wilayaFilter && listing.wilaya !== wilayaFilter) return false;
      return true;
    });
  }, [listings, activityFilter, wilayaFilter]);

  const countByKind = useMemo(() => {
    const counts = new Map<RealEstateKind, number>();
    for (const listing of filteredListings) counts.set(listing.kind, (counts.get(listing.kind) ?? 0) + 1);
    return counts;
  }, [filteredListings]);

  const presentKinds = ALL_KINDS.filter((kind) => (countByKind.get(kind) ?? 0) > 0);

  const searchResults = useMemo(() => {
    const query = normalize(search);
    if (!query) return null;
    return filteredListings.filter((listing) => searchHaystack(listing).includes(query));
  }, [filteredListings, search]);

  function toggleCollapsed(kind: RealEstateKind) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  function listingsOf(kind: RealEstateKind): RealEstateListing[] {
    return filteredListings.filter((listing) => listing.kind === kind);
  }

  function renderListings(items: RealEstateListing[]) {
    return view === "grid" ? (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((listing) => (
          <RealEstateCard key={listing.id} listing={listing} />
        ))}
      </div>
    ) : (
      <div className="flex flex-col gap-4">
        {items.map((listing) => (
          <RealEstateCard key={listing.id} listing={listing} layout="list" />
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
          onClick={() => setActiveKind("all")}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
            activeKind === "all"
              ? "bg-[var(--color-ink)] text-white"
              : "bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-slate-200"
          }`}
        >
          {t("realEstate.explorer.allKinds")} ({filteredListings.length})
        </button>
        {ALL_KINDS.map((kind) => {
          const Icon = KIND_ICONS[kind];
          const count = countByKind.get(kind) ?? 0;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => setActiveKind(kind)}
              disabled={count === 0}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                activeKind === kind
                  ? "bg-[var(--color-ink)] text-white"
                  : "bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-slate-200"
              }`}
            >
              <Icon size={14} /> {t(`realEstate.kindLabels.${kind}`)} ({count})
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full max-w-lg">
            <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("realEstate.explorer.searchPlaceholder")}
              className="admin-input w-full ps-9"
            />
          </div>
          <select
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value as RealEstateActivity | "")}
            className="admin-input w-auto"
          >
            <option value="">{t("machines.filters.allActivities")}</option>
            <option value="vente">{t("activity.vente")}</option>
            <option value="location">{t("activity.location")}</option>
          </select>
          <select value={wilayaFilter} onChange={(e) => setWilayaFilter(e.target.value)} className="admin-input w-auto">
            <option value="">{t("realEstate.fields.wilaya")}</option>
            {wilayas.map((w) => (
              <option key={w.code} value={w.fr}>
                {w.fr}
              </option>
            ))}
          </select>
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
            <LayoutGrid size={15} /> {t("pieces.viewGrid")}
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
            <List size={15} /> {t("pieces.viewList")}
          </button>
        </div>
      </div>

      <div className="mt-6">
        {noSearchResults ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--color-border)] bg-white py-16 text-center">
            <SearchX size={32} className="text-slate-300" />
            <p className="max-w-md text-sm text-[var(--color-text-muted)]">{t("realEstate.explorer.noSearchResults")}</p>
          </div>
        ) : searchResults !== null ? (
          renderListings(searchResults)
        ) : activeKind !== "all" ? (
          renderListings(listingsOf(activeKind))
        ) : filteredListings.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--color-border)] bg-white py-16 text-center">
            <SearchX size={32} className="text-slate-300" />
            <p className="max-w-md text-sm text-[var(--color-text-muted)]">{t("realEstate.explorer.noSearchResults")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {presentKinds.map((kind) => {
              const items = listingsOf(kind);
              const isCollapsed = collapsed.has(kind);
              const Icon = KIND_ICONS[kind];
              return (
                <div key={kind} className="rounded-xl border border-[var(--color-border)] bg-white">
                  <button
                    type="button"
                    onClick={() => toggleCollapsed(kind)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left"
                    aria-expanded={!isCollapsed}
                  >
                    <span className="flex items-center gap-2 font-bold text-[var(--color-ink)]">
                      <Icon size={16} className="text-[var(--color-accent)]" />
                      {t(`realEstate.kindLabels.${kind}`)}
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
