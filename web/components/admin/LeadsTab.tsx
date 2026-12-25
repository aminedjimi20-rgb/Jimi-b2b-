"use client";

import { useMemo, useState } from "react";
import type { Lead, LeadStatus, LeadType } from "@/lib/leads";
import { LEAD_STATUSES } from "@/lib/leadStatus";
import type { PartCategory } from "@/lib/types";
import type { WantedCategory } from "@/lib/wantedListingsStore";
import { Archive, RefreshCw, MessageCircle, Phone, Mail, Check, CheckCircle2 } from "lucide-react";
import { useDeepLinkHighlight } from "./useDeepLinkHighlight";

const TYPE_LABELS: Record<LeadType, string> = {
  buy: "Recherche machine",
  sell: "Vente équipement",
  service: "Demande de service",
  contact: "Contact",
  offer: "J'ai ça (réponse à une recherche)",
};

const TYPE_TONE: Record<LeadType, string> = {
  buy: "bg-blue-50 text-blue-700",
  sell: "bg-teal-50 text-teal-700",
  service: "bg-amber-50 text-amber-700",
  contact: "bg-slate-100 text-slate-700",
  offer: "bg-purple-50 text-purple-700",
};

const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Nouvelle",
  accepted: "Acceptée",
  in_progress: "En cours",
  closed: "Clôturée",
  refused_archived: "Refusée / archivée",
};

// "Toutes" masque par défaut les demandes refusées/archivées pour ne pas
// polluer la vue active — elles restent consultables via le filtre dédié,
// jamais supprimées (cf. contrainte "ne jamais supprimer l'historique").
const STATUS_FILTER_LABELS: Record<LeadStatus | "all", string> = {
  all: "Toutes (actives)",
  new: "Non traitées",
  accepted: "Acceptées",
  in_progress: "En cours",
  closed: "Clôturées",
  refused_archived: "Archivées",
};
const STATUS_FILTER_OPTIONS: (LeadStatus | "all")[] = ["all", ...LEAD_STATUSES];

/** Une demande "Vente équipement" pour une pièce/moule ne collecte pas de
 *  catégorie précise (equipmentType n'en a que 4 : machine/piece/moule/autre).
 *  "autre" sert de catégorie de repli pour "piece" — l'admin la recatégorise
 *  ensuite depuis l'onglet Pièces si besoin, plutôt que de bloquer sur un
 *  choix au moment d'accepter la demande. */
const EQUIPMENT_TYPE_TO_CATEGORY: Record<string, PartCategory> = {
  moule: "moules",
  autre: "autre",
  piece: "autre",
};

/** Même libellés que RealEstateTab.tsx (admin, toujours en français) —
 *  utilisés ici pour composer le titre d'une annonce "Recherché" immobilière
 *  à partir d'une demande "Rechercher un bien" (RealEstateRequestForm). */
const REAL_ESTATE_KIND_LABELS: Record<string, string> = {
  terrain: "Terrain industriel",
  usine: "Usine / unité de production",
  hangar: "Hangar / entrepôt",
  local: "Local industriel/commercial",
  atelier: "Atelier / espace professionnel",
  autre: "Autre bien",
};

/** The "Vendre un équipement" form (pièce/moule) stores its photos as a JSON
 *  array string in lead.data.photos — parse it back for a thumbnail preview
 *  instead of dumping raw JSON in the generic key/value list below. */
function parsePhotos(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

/** Une demande de vente pièce/moule/autre (pas les machines, qui passent déjà
 *  par le flux "Annonces à valider" via /api/listings) peut être acceptée
 *  directement en fiche Pièce (brouillon), à compléter depuis l'onglet Pièces. */
function isAcceptableSellLead(lead: Lead): boolean {
  return lead.type === "sell" && lead.data.equipmentType !== "machine";
}

/** Une demande "Recherche machine" (achat) peut être acceptée pour
 *  enregistrer l'acheteur dans l'onglet Acheteurs, plutôt que de laisser
 *  son contact perdu dans le texte brut de la demande. */
function isAcceptableBuyLead(lead: Lead): boolean {
  return lead.type === "buy";
}

/** Une réponse "J'ai ça" à une annonce "Recherché" publique peut être
 *  acceptée pour enregistrer le fournisseur dans l'onglet Vendeurs. */
function isAcceptableOfferLead(lead: Lead): boolean {
  return lead.type === "offer";
}

function isAcceptableLead(lead: Lead): boolean {
  return isAcceptableSellLead(lead) || isAcceptableBuyLead(lead) || isAcceptableOfferLead(lead);
}

/** Reconstruit une annonce "Recherché" publique à partir d'une demande
 *  "Recherche machine" (achat) — les deux formulaires qui créent ce type de
 *  lead ne renseignent equipmentType que pour pièce/moule/équipement ; son
 *  absence signale une recherche de machine (BuyerRequestForm). */
function buildWantedListingFromBuyLead(lead: Lead) {
  const d = lead.data;
  const category: WantedCategory =
    d.equipmentType === "piece"
      ? "piece"
      : d.equipmentType === "moule"
        ? "moule"
        : d.equipmentType === "immobilier"
          ? "immobilier"
          : d.equipmentType === "equipement"
            ? "autre"
            : "machine";

  const title =
    category === "machine"
      ? d.brand
        ? `Machine ${d.brand} recherchée`
        : "Machine recherchée"
      : category === "immobilier"
        ? `${REAL_ESTATE_KIND_LABELS[d.realEstateKind ?? ""] ?? "Bien immobilier"} recherché${
            d.wilaya ? ` — ${d.wilaya}` : ""
          }`
        : d.reference?.trim() || "Pièce recherchée";

  const details: string[] = [];
  if (d.description) details.push(d.description);
  if (category === "machine") {
    if (d.tonnageMin || d.tonnageMax) details.push(`Tonnage : ${d.tonnageMin || "?"}–${d.tonnageMax || "?"} T`);
    if (d.yearMin) details.push(`Année ≥ ${d.yearMin}`);
    if (d.budgetMin || d.budgetMax) details.push(`Budget : ${d.budgetMin || "?"}–${d.budgetMax || "?"} DA`);
  } else if (category === "immobilier") {
    if (d.surface) details.push(`Superficie souhaitée : ${d.surface}`);
    if (d.budget) details.push(`Budget : ${d.budget} DA`);
  } else if (d.budget) {
    details.push(`Budget : ${d.budget} DA`);
  }

  return {
    title,
    category,
    description: details.join(" · ") || "Détails à préciser — contactez-nous.",
    wilaya: d.wilaya || undefined,
    // Seule une recherche immobilière déclare explicitement vente/location
    // (RealEstateRequestForm) — les autres recherches n'ont pas ce choix et
    // restent "vente" par défaut (absent = vente, voir WantedListing.activity).
    activity: category === "immobilier" && d.realEstateActivity === "location" ? ("location" as const) : undefined,
    status: "published" as const,
    photos: parsePhotos(d.photos),
    videoUrl: d.videoUrl || undefined,
  };
}

export function LeadsTab({
  initialLeads,
  focusId = null,
}: {
  initialLeads: Lead[];
  focusId?: string | null;
}) {
  const [leads, setLeads] = useState(initialLeads);
  const [filterType, setFilterType] = useState<LeadType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "all">("all");
  const [loading, setLoading] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [acceptedIds, setAcceptedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    let list = filterType === "all" ? leads : leads.filter((l) => l.type === filterType);
    list =
      statusFilter === "all"
        ? list.filter((l) => l.status !== "refused_archived")
        : list.filter((l) => l.status === statusFilter);
    return list;
  }, [leads, filterType, statusFilter]);

  useDeepLinkHighlight(focusId ? `lead-${focusId}` : null, filtered.length);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/leads");
      const json = await res.json();
      setLeads(json.leads ?? []);
    } finally {
      setLoading(false);
    }
  }

  async function setStatus(id: string, status: Lead["status"]) {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
    await fetch("/api/admin/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
  }

  // Archivage doux : la demande n'est jamais supprimée, seulement masquée
  // de la vue active ("Toutes") — elle reste consultable via le filtre
  // "Archivées" et peut être restaurée à tout moment via le sélecteur de
  // statut, informations client toujours conservées.
  async function archive(id: string) {
    await setStatus(id, "refused_archived");
  }

/** Enregistre le contact de la demande (nom/téléphone obligatoires) dans
   *  Vendeurs ou Acheteurs selon le type, pour qu'il ne reste pas perdu dans
   *  le texte brut de la demande, et renvoie son id pour qu'il soit lié à la
   *  fiche créée ensuite (sellerId/buyerId) — sans ce lien, la pièce ou la
   *  recherche n'apparaîtrait jamais dans l'historique du contact (onglets
   *  Vendeurs/Acheteurs). findOrCreateSeller/Buyer dédoublonne par téléphone
   *  côté serveur, donc accepter la même personne deux fois ne crée pas deux
   *  fiches. */
  async function registerContact(lead: Lead, endpoint: "sellers" | "buyers"): Promise<{ ok: boolean; id: string | null }> {
    if (!lead.data.name || !lead.data.phone) return { ok: true, id: null }; // rien à enregistrer, pas bloquant
    const res = await fetch(`/api/admin/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: lead.data.name,
        phone: lead.data.phone,
        whatsapp: lead.data.whatsapp || undefined,
        wilaya: lead.data.wilaya || undefined,
      }),
    });
    if (!res.ok) return { ok: false, id: null };
    const json = await res.json().catch(() => null);
    const contact = endpoint === "sellers" ? json?.seller : json?.buyer;
    return { ok: true, id: typeof contact?.id === "string" ? contact.id : null };
  }

  async function accept(lead: Lead) {
    setAcceptingId(lead.id);
    try {
      if (isAcceptableSellLead(lead) && lead.data.equipmentType === "immobilier") {
        const price = Number(lead.data.price);
        // Le propriétaire doit exister AVANT le bien pour pouvoir lui être
        // lié (ownerId) — sans quoi l'annonce n'apparaîtrait jamais dans
        // l'historique de ce vendeur (voir SellersTab.tsx).
        const { ok: ownerOk, id: ownerId } = await registerContact(lead, "sellers");
        const realEstateRes = await fetch("/api/admin/real-estate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: lead.data.realEstateKind || "autre",
            activity: lead.data.realEstateActivity === "location" ? "location" : "vente",
            title: lead.data.title?.trim() || "Bien immobilier à identifier",
            wilaya: lead.data.wilaya || "",
            commune: lead.data.commune || undefined,
            surface: lead.data.surface || undefined,
            description: lead.data.description || "",
            price: price > 0 ? price : null,
            priceOnRequest: !(price > 0),
            photos: parsePhotos(lead.data.photos),
            videoUrl: lead.data.videoUrl || undefined,
            status: "draft",
            ownerId,
          }),
        });
        if (!realEstateRes.ok) {
          alert("Erreur lors de la création de l'annonce immobilière.");
          return;
        }
        if (!ownerOk) {
          alert("Annonce créée, mais l'enregistrement du propriétaire a échoué — à ajouter manuellement dans Vendeurs.");
        }
      } else if (isAcceptableSellLead(lead)) {
        const priceWanted = Number(lead.data.priceWanted);
        const nameOrRef = lead.data.reference?.trim() || lead.data.description?.trim() || "Pièce à identifier";
        const condition = ["neuf", "occasion", "renove"].includes(lead.data.condition ?? "")
          ? lead.data.condition
          : "occasion";
        const description = lead.data.negotiable === "oui"
          ? `${lead.data.description ?? ""} (prix négociable)`.trim()
          : lead.data.description ?? "";
        // Le vendeur doit exister AVANT la pièce pour pouvoir lui lier son id
        // (sellerId) — sans quoi la pièce n'apparaîtrait jamais dans
        // l'historique de ce vendeur.
        const { ok: sellerOk, id: sellerId } = await registerContact(lead, "sellers");
        const partRes = await fetch("/api/admin/parts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: EQUIPMENT_TYPE_TO_CATEGORY[lead.data.equipmentType ?? ""] ?? "autre",
            name: nameOrRef,
            reference: nameOrRef,
            condition,
            wilaya: lead.data.wilaya || undefined,
            description,
            price: priceWanted > 0 ? priceWanted : null,
            priceOnRequest: !(priceWanted > 0),
            photos: parsePhotos(lead.data.photos),
            status: "draft",
            sellerId,
          }),
        });
        if (!partRes.ok) {
          alert("Erreur lors de la création de la fiche.");
          return;
        }
        if (!sellerOk) {
          alert("Fiche créée, mais l'enregistrement du vendeur a échoué — à ajouter manuellement dans Vendeurs.");
        }
      } else if (isAcceptableBuyLead(lead)) {
        // Même logique : l'acheteur doit exister avant la recherche pour lui
        // être lié (buyerId).
        const { ok: buyerOk, id: buyerId } = await registerContact(lead, "buyers");
        const listingRes = await fetch("/api/admin/wanted-listings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...buildWantedListingFromBuyLead(lead), buyerId }),
        });
        if (!buyerOk) {
          alert("Erreur lors de l'enregistrement de l'acheteur.");
          return;
        }
        if (!listingRes.ok) {
          alert("Acheteur enregistré, mais la publication sur la page Recherches a échoué — à créer manuellement.");
        }
      } else if (isAcceptableOfferLead(lead)) {
        const { ok: sellerOk } = await registerContact(lead, "sellers");
        if (!sellerOk) {
          alert("Erreur lors de l'enregistrement du fournisseur.");
          return;
        }
      }
      setAcceptedIds((prev) => new Set(prev).add(lead.id));
      await setStatus(lead.id, "accepted");
    } finally {
      setAcceptingId(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["all", "buy", "sell", "service", "contact", "offer"] as const).map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                filterType === type
                  ? "bg-[var(--color-ink)] text-white"
                  : "bg-white text-[var(--color-text-muted)] ring-1 ring-[var(--color-border)]"
              }`}
            >
              {type === "all" ? "Toutes" : TYPE_LABELS[type]}
            </button>
          ))}
        </div>
        <button
          onClick={refresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)]"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Actualiser
        </button>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {STATUS_FILTER_OPTIONS.map((status) => (
          <button
            key={status}
            onClick={() => setStatusFilter(status)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              statusFilter === status
                ? "bg-[var(--color-accent)] text-white"
                : "bg-white text-[var(--color-text-muted)] ring-1 ring-[var(--color-border)]"
            }`}
          >
            {STATUS_FILTER_LABELS[status]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--color-border)] bg-white p-10 text-center text-sm text-[var(--color-text-muted)]">
          Aucune demande pour le moment.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((lead) => (
            <div
              key={lead.id}
              id={`lead-${lead.id}`}
              className={`rounded-xl border bg-white p-4 md:p-5 ${
                lead.id === focusId ? "border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]" : "border-[var(--color-border)]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${TYPE_TONE[lead.type]}`}>
                    {TYPE_LABELS[lead.type]}
                  </span>
                  <span className="text-xs text-[var(--color-text-muted)]">
                    {new Date(lead.createdAt).toLocaleString("fr-FR")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {isAcceptableLead(lead) &&
                    lead.status !== "accepted" &&
                    lead.status !== "closed" &&
                    lead.status !== "refused_archived" &&
                    !acceptedIds.has(lead.id) && (
                    <button
                      onClick={() => accept(lead)}
                      disabled={acceptingId === lead.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <Check size={14} />
                      {acceptingId === lead.id ? "..." : "Accepter"}
                    </button>
                  )}
                  <select
                    value={lead.status}
                    onChange={(e) => setStatus(lead.id, e.target.value as Lead["status"])}
                    className="rounded-md border border-[var(--color-border)] px-2 py-1 text-xs font-medium"
                  >
                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {lead.status !== "refused_archived" && (
                    <button
                      onClick={() => archive(lead.id)}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
                      aria-label="Archiver"
                      title="Archiver (jamais supprimé, restaurable via le statut)"
                    >
                      <Archive size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {Object.entries(lead.data)
                  .filter(([key]) => key !== "photos" && key !== "videoUrl")
                  .map(([key, value]) => (
                    <div key={key} className="flex gap-1.5">
                      <span className="shrink-0 font-medium text-[var(--color-text-muted)]">{key}:</span>
                      <span className="text-[var(--color-text)]">{value}</span>
                    </div>
                  ))}
              </div>

              {parsePhotos(lead.data.photos).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {parsePhotos(lead.data.photos).map((url, i) => (
                    <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- photos live on a user-configured Cloudinary domain, unknown at build time */}
                      <img
                        src={url}
                        alt={`Photo ${i + 1}`}
                        className="h-16 w-16 rounded-md border border-[var(--color-border)] object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}

              {lead.data.videoUrl && (
                <a
                  href={lead.data.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-xs font-semibold text-[var(--color-accent)] hover:underline"
                >
                  Voir la vidéo jointe →
                </a>
              )}

              {(lead.data.phone || lead.data.email) && (
                <div className="mt-3 flex flex-wrap gap-3 border-t border-[var(--color-border)] pt-3">
                  {lead.data.phone && (
                    <>
                      <a
                        href={`https://wa.me/${lead.data.phone.replace(/[^\d]/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1fa855] hover:underline"
                      >
                        <MessageCircle size={13} /> WhatsApp
                      </a>
                      <a
                        href={`tel:${lead.data.phone}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent)] hover:underline"
                      >
                        <Phone size={13} /> Appeler
                      </a>
                    </>
                  )}
                  {lead.data.email && (
                    <a
                      href={`mailto:${lead.data.email}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent)] hover:underline"
                    >
                      <Mail size={13} /> Email
                    </a>
                  )}
                </div>
              )}

              {acceptedIds.has(lead.id) && (
                <div className="mt-3 border-t border-[var(--color-border)] pt-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={14} />
                    {isAcceptableSellLead(lead) && lead.data.equipmentType === "immobilier"
                      ? "Annonce créée en brouillon (à publier depuis l'onglet Immobilier) et propriétaire enregistré dans Vendeurs"
                      : isAcceptableSellLead(lead)
                        ? "Fiche créée en brouillon (à publier depuis l'onglet Pièces) et vendeur enregistré dans Vendeurs"
                        : isAcceptableOfferLead(lead)
                          ? "Fournisseur enregistré dans l'onglet Vendeurs"
                          : "Acheteur enregistré dans Acheteurs et recherche publiée sur la page Recherches"}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
