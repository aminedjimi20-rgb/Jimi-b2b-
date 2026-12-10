"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { PartCard } from "@/components/PartCard";
import type { ListingActivity, Part, PartCategory } from "@/lib/types";
import { normalize } from "@/lib/catalogSearch";
import { Reveal, stagger } from "@/components/motion/Reveal";
import {
  Zap,
  Cpu,
  Box,
  Droplet,
  Cog,
  Settings2,
  MonitorCog,
  SlidersHorizontal,
  RotateCw,
  Package,
  Search,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  SearchX,
} from "lucide-react";

/**
 * Explorateur de pièces en une seule page : catégories en haut (repliables
 * une fois sélectionné "Toutes les pièces"), recherche texte, grille/liste —
 * remplace l'ancienne navigation où chaque catégorie exigeait une page
 * séparée sans aucune pièce visible sur la page d'accueil du catalogue.
 * Les fiches détail ([category]/[slug]) et les pages de catégorie dédiées
 * (SEO, FAQ) restent inchangées et continuent d'exister séparément.
 */

const CATEGORY_ICONS: Record<PartCategory, typeof Cpu> = {
  electrique: Zap,
  electronique: Cpu,
  hydraulique: Droplet,
  mecanique: Cog,
  automatisme: Settings2,
  "plc-hmi": MonitorCog,
  variateurs: SlidersHorizontal,
  "servo-moteurs": RotateCw,
  moules: Box,
  autre: Package,
};

const ALL_CATEGORIES: PartCategory[] = [
  "electrique",
  "electronique",
  "hydraulique",
  "mecanique",
  "automatisme",
  "plc-hmi",
  "variateurs",
  "servo-moteurs",
  "moules",
  "autre",
];

function searchHaystack(part: Part): string {
  return normalize(
    [part.name, part.reference, part.brand ?? "", part.model ?? "", part.compatibility ?? "", part.description].join(" ")
  );
}

export function PartsExplorer({ parts }: { parts: Part[] }) {
  const t = useTranslations();
  const [activeCategory, setActiveCategory] = useState<PartCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [collapsed, setCollapsed] = useState<Set<PartCategory>>(new Set());
  // Vente/location — jamais mélangées silencieusement : "" affiche tout,
  // mais chaque carte reste identifiée par son badge (voir PartCard.tsx).
  const [activityFilter, setActivityFilter] = useState<ListingActivity | "">("");

  const activityFilteredParts = useMemo(() => {
    if (!activityFilter) return parts;
    return parts.filter((part) => (part.activity ?? "vente") === activityFilter);
  }, [parts, activityFilter]);

  const countByCategory = useMemo(() => {
    const counts = new Map<PartCategory, number>();
    for (const part of activityFilteredParts) counts.set(part.category, (counts.get(part.category) ?? 0) + 1);
    return counts;
  }, [activityFilteredParts]);

  const presentCategories = ALL_CATEGORIES.filter((category) => (countByCategory.get(category) ?? 0) > 0);

  const searchResults = useMemo(() => {
    const query = normalize(search);
    if (!query) return null;
    return activityFilteredParts.filter((part) => searchHaystack(part).includes(query));
  }, [activityFilteredParts, search]);

  function toggleCollapsed(category: PartCategory) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }

  function partsOf(category: PartCategory): Part[] {
    return activityFilteredParts.filter((part) => part.category === category);
  }

  function renderParts(items: Part[]) {
    return view === "grid" ? (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((part, i) => (
          <Reveal key={part.id} variant="scale" delay={stagger(i)}>
            <PartCard part={part} index={i} />
          </Reveal>
        ))}
      </div>
    ) : (
      <div className="flex flex-col gap-4">
        {items.map((part, i) => (
          <Reveal key={part.id} variant="scale" delay={stagger(i)}>
            <PartCard part={part} index={i} layout="list" />
          </Reveal>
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
          {t("pieces.allCategories")} ({activityFilteredParts.length})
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
              <Icon size={14} /> {t(`pieces.categories.${category}.title`)} ({count})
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
              placeholder={t("pieces.searchPlaceholder")}
              className="admin-input w-full ps-9"
            />
          </div>
          <select
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value as ListingActivity | "")}
            className="admin-input w-auto"
          >
            <option value="">{t("machines.filters.allActivities")}</option>
            <option value="vente">{t("activity.vente")}</option>
            <option value="location">{t("activity.location")}</option>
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
            <p className="max-w-md text-sm text-[var(--color-text-muted)]">{t("pieces.noSearchResults")}</p>
          </div>
        ) : searchResults !== null ? (
          renderParts(searchResults)
        ) : activeCategory !== "all" ? (
          renderParts(partsOf(activeCategory))
        ) : (
          <div className="flex flex-col gap-3">
            {presentCategories.map((category) => {
              const items = partsOf(category);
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
                      {t(`pieces.categories.${category}.title`)}
                      <span className="rounded-full bg-[var(--color-surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--color-text-muted)]">
                        {items.length}
                      </span>
                    </span>
                    {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                  </button>
                  {!isCollapsed && <div className="border-t border-[var(--color-border)] p-4">{renderParts(items)}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
