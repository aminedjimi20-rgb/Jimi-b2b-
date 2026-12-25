"use client";

import { useMemo, useState, FormEvent } from "react";
import type { RealEstateListing, RealEstateKind, RealEstateActivity, RealEstateStatus } from "@/lib/realEstateStore";
import type { SellerProfile } from "@/lib/sellers";
import { PhotoUploader, VideoUploader } from "@/components/forms/MediaUploader";
import { wilayas } from "@/lib/wilayas";
import { Plus, Trash2, Lock, RefreshCw, Pencil, X, Search, ImageOff } from "lucide-react";

const KIND_LABELS: Record<RealEstateKind, string> = {
  terrain: "Terrain industriel",
  usine: "Usine / unité de production",
  hangar: "Hangar / entrepôt",
  local: "Local industriel/commercial",
  atelier: "Atelier / espace professionnel",
  autre: "Autre",
};

const ACTIVITY_LABELS: Record<RealEstateActivity, string> = {
  vente: "Vente",
  location: "Location",
};

const STATUS_LABELS: Record<RealEstateStatus, string> = {
  draft: "Brouillon",
  pending: "À valider",
  published: "Publiée",
  rejected: "Rejetée",
  reserved: "Réservée",
  sold: "Vendue",
  rented: "Louée",
};

const STATUS_STYLES: Record<RealEstateStatus, string> = {
  draft: "bg-slate-100 text-slate-600",
  pending: "bg-amber-50 text-amber-700",
  published: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
  reserved: "bg-purple-50 text-purple-700",
  sold: "bg-blue-50 text-blue-700",
  rented: "bg-blue-50 text-blue-700",
};

export function RealEstateTab({
  initialListings,
  sellers = [],
}: {
  initialListings: RealEstateListing[];
  /** Pour pouvoir rattacher un bien ajouté directement depuis l'admin à un
   *  vendeur/propriétaire déjà enregistré (ownerId) — sinon l'onglet
   *  « Vendeurs » ne peut jamais l'afficher dans sa fiche (SellersTab.tsx). */
  sellers?: SellerProfile[];
}) {
  const [listings, setListings] = useState(initialListings);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newPhotos, setNewPhotos] = useState<string[]>([]);
  const [newVideo, setNewVideo] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<RealEstateStatus | "all">("all");

  const editingListing = editingId ? listings.find((l) => l.id === editingId) ?? null : null;
  const sellerById = useMemo(() => new Map(sellers.map((s) => [s.id, s])), [sellers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter((l) => {
      if (filterStatus !== "all" && l.status !== filterStatus) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        l.wilaya.toLowerCase().includes(q) ||
        (l.commune ?? "").toLowerCase().includes(q)
      );
    });
  }, [listings, search, filterStatus]);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/real-estate");
      const json = await res.json();
      setListings(json.listings ?? []);
    } finally {
      setLoading(false);
    }
  }

  function startAdd() {
    setEditingId(null);
    setNewPhotos([]);
    setNewVideo(null);
    setShowForm(true);
  }

  function startEdit(l: RealEstateListing) {
    setEditingId(l.id);
    setNewPhotos(l.photos ?? []);
    setNewVideo(l.videoUrl ?? null);
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setNewPhotos([]);
    setNewVideo(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    const formData = new FormData(e.currentTarget);
    const payload = Object.fromEntries(formData.entries());

    try {
      const res = await fetch(editingId ? `/api/admin/real-estate/${editingId}` : "/api/admin/real-estate", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          priceOnRequest: formData.get("priceOnRequest") === "on",
          photos: newPhotos,
          videoUrl: newVideo,
        }),
      });
      if (res.ok) {
        cancelForm();
        await refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function setStatus(id: string, status: RealEstateStatus) {
    setListings((prev) =>
      prev.map((l) => (l.id === id ? { ...l, status, available: status === "sold" || status === "rented" ? false : l.available } : l))
    );
    await fetch(`/api/admin/real-estate/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  }

  async function remove(id: string) {
    if (!confirm("Supprimer définitivement cette annonce immobilière ?")) return;
    setListings((prev) => prev.filter((l) => l.id !== id));
    await fetch(`/api/admin/real-estate/${id}`, { method: "DELETE" });
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--color-text-muted)]">
          Terrains, usines, hangars, locaux et ateliers — annonces immobilières, à valider, vendues ou
          louées. Une annonce <strong>Publiée</strong> apparaît sur <strong>/terrains-locaux-industriels</strong>{" "}
          tant qu&apos;elle reste disponible ; jamais publiée automatiquement.
        </p>
        <div className="flex gap-2">
          <button
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)]"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Actualiser
          </button>
          <button
            onClick={() => (showForm && !editingId ? cancelForm() : startAdd())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0b58ad]"
          >
            <Plus size={14} /> Ajouter un bien
          </button>
        </div>
      </div>

      {showForm && (
        <form
          key={editingId ?? "new"}
          onSubmit={onSubmit}
          className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5 sm:grid-cols-3"
        >
          <div className="flex items-center justify-between sm:col-span-3">
            <p className="text-sm font-bold text-[var(--color-ink)]">
              {editingListing ? `Modifier : ${editingListing.title}` : "Nouveau bien immobilier"}
            </p>
            <button type="button" onClick={cancelForm} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Fermer">
              <X size={16} />
            </button>
          </div>

          <select name="kind" defaultValue={editingListing?.kind ?? "terrain"} className="admin-input">
            {Object.entries(KIND_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select name="activity" defaultValue={editingListing?.activity ?? "vente"} className="admin-input">
            {Object.entries(ACTIVITY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select name="status" defaultValue={editingListing?.status ?? "draft"} className="admin-input">
            {Object.entries(STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input
            name="title"
            required
            defaultValue={editingListing?.title}
            placeholder="Titre de l'annonce"
            className="admin-input sm:col-span-3"
          />
          <select name="wilaya" defaultValue={editingListing?.wilaya ?? ""} className="admin-input">
            <option value="">Wilaya</option>
            {wilayas.map((w) => (
              <option key={w.code} value={w.fr}>
                {w.fr}
              </option>
            ))}
          </select>
          <input name="commune" defaultValue={editingListing?.commune ?? ""} placeholder="Commune (optionnel)" className="admin-input" />
          <input name="surface" defaultValue={editingListing?.surface ?? ""} placeholder="Superficie (ex: 800 m²)" className="admin-input" />
          <select name="ownerId" defaultValue={editingListing?.ownerId ?? ""} className="admin-input sm:col-span-3">
            <option value="">Aucun propriétaire (ajouté directement par l&apos;admin)</option>
            {sellers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.company ? ` — ${s.company}` : ""} ({s.phone})
              </option>
            ))}
          </select>
          <input
            name="price"
            type="number"
            defaultValue={editingListing?.price ?? ""}
            placeholder="Prix de vente ou loyer (DA)"
            className="admin-input"
          />
          <label className="flex items-center gap-2 text-sm text-[var(--color-text)]">
            <input type="checkbox" name="priceOnRequest" defaultChecked={editingListing?.priceOnRequest} /> Prix sur demande
          </label>
          <textarea
            name="description"
            defaultValue={editingListing?.description}
            placeholder="Description et caractéristiques"
            rows={3}
            className="admin-input sm:col-span-3"
          />

          <div className="sm:col-span-3">
            <p className="mb-2 mt-1 text-xs font-bold uppercase tracking-wide text-[var(--color-accent)]">Photos</p>
            <PhotoUploader value={newPhotos} onChange={setNewPhotos} />
          </div>
          <div className="sm:col-span-3">
            <p className="mb-2 mt-1 text-xs font-bold uppercase tracking-wide text-[var(--color-accent)]">Vidéo</p>
            <VideoUploader value={newVideo} onChange={setNewVideo} />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--color-ink)] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1b262f] sm:col-span-3"
          >
            {submitting ? "Enregistrement..." : editingListing ? "Enregistrer les modifications" : "Ajouter le bien"}
          </button>
        </form>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher : titre, wilaya, commune..."
            className="admin-input w-full pl-8"
          />
        </div>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as RealEstateStatus | "all")} className="admin-input">
          <option value="all">Tous les statuts</option>
          {Object.entries(STATUS_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <span className="text-xs text-[var(--color-text-muted)]">
          {filtered.length} / {listings.length}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-white">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] text-start text-xs uppercase tracking-wide text-[var(--color-text-muted)]">
              <th className="px-4 py-3 text-start">Photo</th>
              <th className="px-4 py-3 text-start">Bien</th>
              <th className="px-4 py-3 text-start">Propriétaire</th>
              <th className="px-4 py-3 text-start">Type</th>
              <th className="px-4 py-3 text-start">Activité</th>
              <th className="px-4 py-3 text-start">Disponibilité</th>
              <th className="px-4 py-3 text-start">Statut</th>
              <th className="px-4 py-3 text-start"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((l) => (
              <tr key={l.id} className="border-b border-[var(--color-border)] last:border-0">
                <td className="px-4 py-3">
                  {l.photos[0] ? (
                    <a href={l.photos[0]} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- miniature admin depuis une URL Cloudinary externe, pas une image du site public à optimiser */}
                      <img
                        src={l.photos[0]}
                        alt={l.title}
                        className="h-12 w-12 rounded-md border border-[var(--color-border)] object-cover"
                      />
                    </a>
                  ) : (
                    <span className="flex h-12 w-12 items-center justify-center rounded-md border border-dashed border-[var(--color-border)] text-slate-300">
                      <ImageOff size={18} />
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-medium text-[var(--color-ink)]">
                  {l.title}
                  <p className="mt-0.5 text-xs font-normal text-[var(--color-text-muted)]">
                    {[l.wilaya, l.commune, l.surface].filter(Boolean).join(" · ")}
                  </p>
                </td>
                <td className="px-4 py-3 text-xs">
                  {l.isDemo ? (
                    <span className="text-slate-400">—</span>
                  ) : l.ownerId && sellerById.get(l.ownerId) ? (
                    (() => {
                      const owner = sellerById.get(l.ownerId!)!;
                      return (
                        <>
                          <p className="font-semibold text-[var(--color-ink)]">{owner.name}</p>
                          {owner.company && <p className="text-[var(--color-text-muted)]">{owner.company}</p>}
                        </>
                      );
                    })()
                  ) : l.ownerId ? (
                    <span className="text-slate-400">Propriétaire inconnu</span>
                  ) : (
                    <span className="text-slate-400">Ajouté par l&apos;admin</span>
                  )}
                </td>
                <td className="px-4 py-3">{KIND_LABELS[l.kind]}</td>
                <td className="px-4 py-3">{ACTIVITY_LABELS[l.activity]}</td>
                <td className="px-4 py-3">
                  {l.available ? (
                    <span className="text-xs font-semibold text-emerald-600">Disponible</span>
                  ) : (
                    <span className="text-xs font-semibold text-slate-400">Indisponible</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {l.isDemo ? (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[l.status]}`}>
                      {STATUS_LABELS[l.status]}
                    </span>
                  ) : (
                    <select
                      value={l.status}
                      onChange={(e) => setStatus(l.id, e.target.value as RealEstateStatus)}
                      className="rounded-md border border-[var(--color-border)] px-2 py-1 text-xs font-medium"
                    >
                      {Object.entries(STATUS_LABELS).map(([v, label]) => (
                        <option key={v} value={v}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-4 py-3 text-end">
                  {!l.isDemo && (
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => startEdit(l)} className="rounded-md p-1.5 text-[var(--color-accent)] hover:bg-blue-50" aria-label="Modifier" title="Modifier">
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => remove(l.id)} className="rounded-md p-1.5 text-red-500 hover:bg-red-50" aria-label="Supprimer">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                  {l.isDemo && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <Lock size={11} /> Démo
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-sm text-[var(--color-text-muted)]">
                  Aucun bien immobilier ne correspond à la recherche.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
