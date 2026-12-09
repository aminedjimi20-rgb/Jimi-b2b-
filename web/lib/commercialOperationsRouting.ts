import { getMachines, getParts } from "@/lib/data";
import { submitMachineForReview } from "@/lib/machinesStore";
import { addRuntimePart } from "@/lib/partsStore";
import { getWantedListings, addWantedListing, type WantedCategory } from "@/lib/wantedListingsStore";
import { getLeads, addLead, type LeadType } from "@/lib/leads";
import { getRealEstateListings, addRealEstateListing, type RealEstateKind } from "@/lib/realEstateStore";
import { findOrCreateBuyer, getBuyers } from "@/lib/buyers";
import { findOrCreateSeller, getSellers } from "@/lib/sellers";
import { normalize } from "@/lib/catalogSearch";
import type { CommercialOperation, DuplicateMatch, OperationFields, OperationKind } from "@/lib/commercialOperations";

/**
 * Deuxième moitié de la fonctionnalité "Transformer en opérations
 * commerciales" (voir lib/commercialOperations.ts pour le stockage des
 * propositions) : détection de doublons avant proposition, puis routage
 * vers les stores RÉELS existants (machines, pièces, recherches, leads) —
 * uniquement sur action explicite "Confirmer et créer" de l'admin, jamais
 * automatique. Réutilise findOrCreateBuyer/findOrCreateSeller (même
 * contact unique par téléphone normalisé que le reste du site).
 */

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

// ---- Détection de doublons (avant proposition à l'admin) -------------------

export async function findPossibleDuplicate(
  kind: OperationKind,
  contactPhone: string,
  fields: OperationFields
): Promise<DuplicateMatch | null> {
  const phone = normalizePhone(contactPhone);
  if (!phone) return null;

  if (kind === "sell_machine") {
    const brandModel = normalize(`${fields.brand} ${fields.model}`).trim();
    if (!brandModel) return null;
    const [machines, sellers] = await Promise.all([getMachines(), getSellers()]);
    const sellerIds = new Set(sellers.filter((s) => normalizePhone(s.phone) === phone).map((s) => s.id));
    if (sellerIds.size === 0) return null;
    const match = machines.find(
      (m) => m.sellerId && sellerIds.has(m.sellerId) && normalize(`${m.brand} ${m.model}`).includes(brandModel)
    );
    return match ? { collection: "machines", id: match.id, label: `${match.brand} ${match.model} (${match.status})` } : null;
  }

  if (kind === "sell_part") {
    const reference = normalize(fields.partReference).trim();
    if (!reference) return null;
    const [parts, sellers] = await Promise.all([getParts(), getSellers()]);
    const sellerIds = new Set(sellers.filter((s) => normalizePhone(s.phone) === phone).map((s) => s.id));
    if (sellerIds.size === 0) return null;
    const match = parts.find(
      (p) => p.sellerId && sellerIds.has(p.sellerId) && p.reference && normalize(p.reference) === reference
    );
    return match ? { collection: "parts", id: match.id, label: `${match.name} (réf. ${match.reference})` } : null;
  }

  if (kind === "buy_machine" || kind === "buy_part" || kind === "buy_real_estate") {
    const titleNorm = normalize(fields.title || fields.description).trim();
    const firstWord = titleNorm.split(" ")[0];
    if (!firstWord) return null;
    const [listings, buyers] = await Promise.all([getWantedListings(), getBuyers()]);
    const buyerIds = new Set(buyers.filter((b) => normalizePhone(b.phone) === phone).map((b) => b.id));
    if (buyerIds.size === 0) return null;
    const match = listings.find((l) => l.buyerId && buyerIds.has(l.buyerId) && normalize(l.title).includes(firstWord));
    return match ? { collection: "wantedListings", id: match.id, label: match.title } : null;
  }

  if (kind === "real_estate") {
    const propertyKindNorm = normalize(fields.propertyKind).trim();
    const [listings, sellers] = await Promise.all([getRealEstateListings(), getSellers()]);
    const ownerIds = new Set(sellers.filter((s) => normalizePhone(s.phone) === phone).map((s) => s.id));
    if (ownerIds.size === 0) return null;
    const match = listings.find(
      (r) =>
        r.ownerId &&
        ownerIds.has(r.ownerId) &&
        (!propertyKindNorm || r.kind === fields.propertyKind || normalize(r.title).includes(propertyKindNorm))
    );
    return match ? { collection: "realEstate", id: match.id, label: `${match.title} (${match.status})` } : null;
  }

  if (kind === "service" || kind === "other") {
    const leads = await getLeads();
    const type: LeadType = kind === "service" ? "service" : "contact";
    const match = leads.find(
      (l) => l.type === type && l.status !== "closed" && normalizePhone(l.data.phone || "") === phone
    );
    return match ? { collection: "leads", id: match.id, label: `${match.data.message?.slice(0, 60) || match.type}` } : null;
  }

  return null;
}

// ---- Création réelle (sur confirmation explicite) --------------------------

export interface ConfirmValidationError {
  field: string;
  message: string;
}

export type ConfirmResult =
  | { ok: true; resultRef: { collection: DuplicateMatch["collection"]; id: string } }
  | { ok: false; errors: ConfirmValidationError[] };

function parsePrice(raw: string): { price: number | null; priceOnRequest: boolean } {
  const digits = raw.replace(/[^\d.]/g, "");
  const value = digits ? Number(digits) : NaN;
  if (Number.isFinite(value) && value > 0) return { price: value, priceOnRequest: false };
  return { price: null, priceOnRequest: true };
}

/** requestedTonnage/detectedTonnageFromPhoto sont du texte libre tel que
 *  déclaré par le client ou lu sur une photo (ex. "160T", "160 tonnes") —
 *  jamais un nombre pur, contrairement à ce que `Number()` seul suppose. */
function parseTonnage(raw: string): number {
  const digits = raw.replace(/[^\d.]/g, "");
  return digits ? Number(digits) : NaN;
}

async function createSellMachine(op: CommercialOperation): Promise<ConfirmResult> {
  const errors: ConfirmValidationError[] = [];
  const { fields } = op;
  if (!fields.brand.trim()) errors.push({ field: "brand", message: "La marque est requise." });
  if (!fields.model.trim()) errors.push({ field: "model", message: "Le modèle est requis." });
  const tonnage = parseTonnage(fields.tonnage || fields.requestedTonnage || fields.detectedTonnageFromPhoto);
  if (!Number.isFinite(tonnage) || tonnage <= 0) {
    errors.push({ field: "tonnage", message: "Le tonnage (nombre) est requis — vérifiez avec le client en cas de doute." });
  }
  if (!fields.location.trim()) errors.push({ field: "location", message: "La localisation (wilaya) est requise." });
  if (errors.length > 0) return { ok: false, errors };

  const { seller } = await findOrCreateSeller({
    name: op.contactName || op.contactPhone,
    phone: op.contactPhone,
    whatsapp: op.contactPhone,
    email: null,
    wilaya: fields.location,
    company: null,
  });
  const { price, priceOnRequest } = parsePrice(fields.price);
  const machine = await submitMachineForReview({
    brand: fields.brand,
    model: fields.model,
    tonnage,
    year: null,
    drive: "hydraulique",
    // La grande majorité des machines sont à la vente — "non precise" ne
    // doit jamais bloquer la création (contrairement à real_estate, où le
    // partage vente/location est trop équilibré pour deviner), mais
    // "location" explicite est toujours respectée.
    activity: fields.activity === "location" ? "location" : "vente",
    wilaya: fields.location,
    price,
    priceOnRequest,
    description: fields.description,
    photos: op.selectedPhotos,
    sellerId: seller.id,
    sourceConversationId: op.conversationId,
  });
  return { ok: true, resultRef: { collection: "machines", id: machine.id } };
}

async function createSellPart(op: CommercialOperation): Promise<ConfirmResult> {
  const { fields } = op;
  if (!fields.partReference.trim() && !fields.description.trim()) {
    return {
      ok: false,
      errors: [{ field: "partReference", message: "Une référence ou une description est requise." }],
    };
  }
  const { seller } = await findOrCreateSeller({
    name: op.contactName || op.contactPhone,
    phone: op.contactPhone,
    whatsapp: op.contactPhone,
    email: null,
    wilaya: fields.location || null,
    company: null,
  });
  const { price, priceOnRequest } = parsePrice(fields.price);
  const condition = fields.condition === "non precise" ? "occasion" : fields.condition;
  const part = await addRuntimePart({
    // Catégorie laissée à "autre" : le texte client ne permet pas de
    // déduire fiablement l'une des 10 catégories de pièces — l'admin la
    // corrige en un clic depuis l'onglet Pièces (déjà en statut "draft",
    // jamais publiée telle quelle).
    category: "autre",
    name: fields.partReference || fields.machineType || fields.description.slice(0, 80) || "Pièce proposée par un client",
    reference: fields.partReference,
    brand: fields.brand || undefined,
    model: fields.model || undefined,
    wilaya: fields.location || undefined,
    quantity: fields.quantity || null,
    description: fields.description,
    condition,
    status: "draft",
    activity: fields.activity === "location" ? "location" : "vente",
    price,
    priceOnRequest,
    photos: op.selectedPhotos,
    sellerId: seller.id,
    sourceConversationId: op.conversationId,
  });
  return { ok: true, resultRef: { collection: "parts", id: part.id } };
}

async function createWanted(op: CommercialOperation, category: WantedCategory): Promise<ConfirmResult> {
  const { fields } = op;
  const title = fields.title.trim() || fields.description.trim().slice(0, 80);
  if (!title) {
    return { ok: false, errors: [{ field: "title", message: "Un titre ou une description est requis." }] };
  }
  const { buyer } = await findOrCreateBuyer({
    name: op.contactName || op.contactPhone,
    phone: op.contactPhone,
    whatsapp: op.contactPhone,
    email: null,
    wilaya: fields.location || null,
    company: null,
  });
  const listing = await addWantedListing({
    title,
    category,
    description: fields.description,
    wilaya: fields.location || undefined,
    quantity: fields.quantity || null,
    activity: fields.activity === "location" ? "location" : "vente",
    // Jamais publiée automatiquement : l'admin la publie explicitement
    // depuis l'onglet "Recherches publiées" une fois relue.
    status: "draft",
    buyerId: buyer.id,
    sourceConversationId: op.conversationId,
  });
  return { ok: true, resultRef: { collection: "wantedListings", id: listing.id } };
}

const VALID_PROPERTY_KINDS: RealEstateKind[] = ["terrain", "usine", "hangar", "local", "atelier", "autre"];

function coercePropertyKind(raw: string): RealEstateKind {
  const normalized = raw.trim().toLowerCase();
  return (VALID_PROPERTY_KINDS as string[]).includes(normalized) ? (normalized as RealEstateKind) : "autre";
}

async function createRealEstate(op: CommercialOperation): Promise<ConfirmResult> {
  const errors: ConfirmValidationError[] = [];
  const { fields } = op;
  if (!fields.propertyKind.trim() && !fields.title.trim() && !fields.description.trim()) {
    errors.push({ field: "propertyKind", message: "Le type de bien (terrain, usine, hangar...) est requis." });
  }
  if (!fields.location.trim()) errors.push({ field: "location", message: "La localisation (wilaya) est requise." });
  // Jamais déduite par défaut (ex. "vente" par défaut) : vendre et louer
  // sont deux opérations différentes, l'admin doit confirmer laquelle.
  if (fields.activity === "non precise") {
    errors.push({ field: "activity", message: "Vente ou location : à confirmer avec le client avant de créer l'annonce." });
  }
  if (errors.length > 0) return { ok: false, errors };

  const { seller } = await findOrCreateSeller({
    name: op.contactName || op.contactPhone,
    phone: op.contactPhone,
    whatsapp: op.contactPhone,
    email: null,
    wilaya: fields.location,
    company: null,
  });
  const { price, priceOnRequest } = parsePrice(fields.price);
  const listing = await addRealEstateListing({
    kind: coercePropertyKind(fields.propertyKind),
    activity: fields.activity as "vente" | "location",
    title: fields.title.trim() || fields.description.trim().slice(0, 80) || "Bien proposé par un client",
    wilaya: fields.location,
    surface: fields.surface || undefined,
    description: fields.description,
    price,
    priceOnRequest,
    available: true,
    // Jamais publiée automatiquement : en attente de validation admin,
    // comme toute machine/pièce issue d'une conversion de conversation.
    status: "pending",
    photos: op.selectedPhotos,
    ownerId: seller.id,
    sourceConversationId: op.conversationId,
  });
  return { ok: true, resultRef: { collection: "realEstate", id: listing.id } };
}

async function createLead(op: CommercialOperation, type: LeadType): Promise<ConfirmResult> {
  const { fields } = op;
  const message = (type === "service" ? fields.issueDescription || fields.description : fields.description).trim();
  if (!message) {
    return {
      ok: false,
      errors: [{ field: type === "service" ? "issueDescription" : "description", message: "Une description est requise." }],
    };
  }
  const lead = await addLead(type, {
    name: op.contactName || "",
    phone: op.contactPhone,
    message,
    machineModel: [fields.brand, fields.model].filter(Boolean).join(" "),
    sourceConversationId: op.conversationId,
  });
  return { ok: true, resultRef: { collection: "leads", id: lead.id } };
}

/** Crée réellement l'enregistrement correspondant à une opération validée
 *  — appelée UNIQUEMENT par l'action "Confirmer et créer" (jamais à
 *  l'extraction). Valide d'abord les champs requis pour le type de
 *  création ciblé : si des informations manquent, ne crée rien et renvoie
 *  les erreurs précises, plutôt que d'inventer une valeur par défaut. */
export async function createFromOperation(operation: CommercialOperation): Promise<ConfirmResult> {
  switch (operation.kind) {
    case "sell_machine":
      return createSellMachine(operation);
    case "sell_part":
      return createSellPart(operation);
    case "buy_machine":
      return createWanted(operation, "machine");
    case "buy_part":
      return createWanted(operation, "piece");
    case "service":
      return createLead(operation, "service");
    case "real_estate":
      return createRealEstate(operation);
    case "buy_real_estate":
      return createWanted(operation, "immobilier");
    case "other":
      return createLead(operation, "contact");
  }
}
