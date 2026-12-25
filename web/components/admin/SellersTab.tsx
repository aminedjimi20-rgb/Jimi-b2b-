"use client";

import { useMemo, useState } from "react";
import type { Machine, Part } from "@/lib/types";
import type { SellerProfile } from "@/lib/sellers";
import type { BuyerProfile } from "@/lib/buyers";
import type { RealEstateListing } from "@/lib/realEstateStore";
import { RefreshCw, MessageCircle, Phone, Mail, MessageSquareText, UserCheck2, Search } from "lucide-react";

// Même numéro WhatsApp = même contact — mais SellerProfile et BuyerProfile
// restent deux fiches séparées (une personne peut vendre ET acheter). Ce
// repli local évite d'importer lib/sellers.ts / lib/buyers.ts (fs,
// firebase-admin) en valeur dans ce composant client.
function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

/** Lien profond vers l'onglet Finances, formulaire pré-rempli et lié à cet
 *  enregistrement précis (voir FinanceTab.tsx) — le garde-fou serveur
 *  (lib/transactions.ts) refuse une deuxième vente pour le même id. */
function recordSaleHref(collection: "machines" | "parts" | "realEstate", id: string, reference: string): string {
  const params = new URLSearchParams({ tab: "finance", relatedCollection: collection, relatedId: id, reference });
  return `/admin/dashboard?${params.toString()}`;
}
import { useDeepLinkHighlight } from "./useDeepLinkHighlight";

const STATUS_LABELS: Record<string, string> = {
  draft: "Brouillon",
  pending: "En attente",
  published: "Publiée",
  rejected: "Rejetée",
  reserved: "Réservée",
  sold: "Vendue",
  archived: "Archivée",
};

const STATUS_TONE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600",
  pending: "bg-amber-50 text-amber-700",
  published: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
  reserved: "bg-purple-50 text-purple-700",
  sold: "bg-blue-50 text-blue-700",
  rented: "bg-blue-50 text-blue-700",
  archived: "bg-slate-100 text-slate-500",
};

const REAL_ESTATE_STATUS_LABELS: Record<string, string> = {
  draft: "Brouillon",
  pending: "À valider",
  published: "Publiée",
  rejected: "Rejetée",
  reserved: "Réservée",
  sold: "Vendue",
  rented: "Louée",
};

export function SellersTab({
  initialSellers,
  machines,
  parts = [],
  realEstate = [],
  buyers = [],
  focusId = null,
}: {
  initialSellers: SellerProfile[];
  machines: Machine[];
  parts?: Part[];
  realEstate?: RealEstateListing[];
  buyers?: BuyerProfile[];
  focusId?: string | null;
}) {
  const [sellers, setSellers] = useState(initialSellers);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  useDeepLinkHighlight(focusId ? `seller-${focusId}` : null, sellers.length);

  const filteredSellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sellers;
    return sellers.filter((s) =>
      [s.name, s.company, s.phone, s.whatsapp, s.email, s.wilaya]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(q))
    );
  }, [sellers, search]);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/sellers");
      const json = await res.json();
      setSellers(json.sellers ?? []);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--color-text-muted)]">
          Coordonnées privées des vendeurs — <strong>jamais visibles publiquement</strong>.
        </p>
        <button
          onClick={refresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)]"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Actualiser
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher : nom, société, téléphone, email, wilaya..."
            className="admin-input w-full pl-8"
          />
        </div>
        <span className="text-xs text-[var(--color-text-muted)]">
          {filteredSellers.length} / {sellers.length}
        </span>
      </div>

      {sellers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--color-border)] bg-white p-10 text-center text-sm text-[var(--color-text-muted)]">
          Aucun vendeur pour le moment.
        </p>
      ) : filteredSellers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--color-border)] bg-white p-10 text-center text-sm text-[var(--color-text-muted)]">
          Aucun vendeur ne correspond à la recherche.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredSellers.map((s) => {
            const sellerMachines = machines.filter((m) => m.sellerId === s.id);
            const sellerParts = parts.filter((p) => p.sellerId === s.id);
            const sellerRealEstate = realEstate.filter((r) => r.ownerId === s.id);
            const alsoBuyer = buyers.find((b) => normalizePhone(b.phone) === normalizePhone(s.phone));
            return (
              <div
                key={s.id}
                id={`seller-${s.id}`}
                className={`rounded-xl border bg-white p-4 md:p-5 ${
                  s.id === focusId ? "border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]" : "border-[var(--color-border)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--color-ink)]">
                      {s.name} {s.company && <span className="font-normal text-[var(--color-text-muted)]">— {s.company}</span>}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {s.wilaya || "—"} · Inscrit le {new Date(s.createdAt).toLocaleDateString("fr-FR")}
                    </p>
                    {alsoBuyer && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                        <UserCheck2 size={12} /> Même numéro aussi enregistré côté Acheteurs ({alsoBuyer.name})
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <a
                      href={`https://wa.me/${(s.whatsapp || s.phone).replace(/[^\d]/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#1fa855] hover:underline"
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </a>
                    <a
                      href={`tel:${s.phone}`}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--color-accent)] hover:underline"
                    >
                      <Phone size={13} /> {s.phone}
                    </a>
                    {s.email && (
                      <a
                        href={`mailto:${s.email}`}
                        className="inline-flex items-center gap-1 font-semibold text-[var(--color-accent)] hover:underline"
                      >
                        <Mail size={13} /> {s.email}
                      </a>
                    )}
                    <a
                      href={`/admin/dashboard?tab=conversations&phone=${encodeURIComponent(s.phone)}`}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--color-text-muted)] hover:underline"
                    >
                      <MessageSquareText size={13} /> Conversations
                    </a>
                  </div>
                </div>

                {sellerMachines.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-3">
                    {sellerMachines.map((m) => (
                      <span
                        key={m.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--color-text)]"
                      >
                        {m.brand} {m.model} ({m.tonnage}T)
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${STATUS_TONE[m.status]}`}>
                          {STATUS_LABELS[m.status]}
                        </span>
                        {m.status === "sold" && (
                          <a
                            href={recordSaleHref("machines", m.id, `${m.brand} ${m.model}`)}
                            className="font-semibold text-sky-700 hover:underline"
                          >
                            Enregistrer la vente →
                          </a>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {sellerParts.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-3">
                    {sellerParts.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--color-text)]"
                      >
                        {p.name} ({p.reference})
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${STATUS_TONE[p.status]}`}>
                          {STATUS_LABELS[p.status]}
                        </span>
                        {p.status === "sold" && (
                          <a
                            href={recordSaleHref("parts", p.id, `${p.name} (réf. ${p.reference})`)}
                            className="font-semibold text-sky-700 hover:underline"
                          >
                            Enregistrer la vente →
                          </a>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {sellerRealEstate.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-3">
                    {sellerRealEstate.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--color-text)]"
                      >
                        {r.title}
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${STATUS_TONE[r.status] ?? "bg-slate-100 text-slate-600"}`}>
                          {REAL_ESTATE_STATUS_LABELS[r.status] ?? r.status}
                        </span>
                        {(r.status === "sold" || r.status === "rented") && (
                          <a
                            href={recordSaleHref("realEstate", r.id, r.title)}
                            className="font-semibold text-sky-700 hover:underline"
                          >
                            Enregistrer {r.status === "rented" ? "la location" : "la vente"} →
                          </a>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
