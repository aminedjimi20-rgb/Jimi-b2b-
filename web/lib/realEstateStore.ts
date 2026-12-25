import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { randomUUID } from "crypto";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";

/**
 * Catalogue "Terrains et locaux industriels" — terrains, usines, hangars,
 * locaux et ateliers proposés à la vente ou à la location. Séparé des
 * Machines/Pièces (jamais mélangé) mais même logique de cycle de vie
 * (draft/pending/published/rejected/reserved/sold/rented) et même
 * réutilisation du contact unique par numéro WhatsApp normalisé : le
 * propriétaire d'un bien est un SellerProfile (lib/sellers.ts) comme un
 * vendeur de machine — un même contact peut vendre une machine ET un
 * terrain sans jamais être dupliqué.
 */

export type RealEstateKind = "terrain" | "usine" | "hangar" | "local" | "atelier" | "autre";
export type RealEstateActivity = "vente" | "location";
export type RealEstateStatus = "draft" | "pending" | "published" | "rejected" | "reserved" | "sold" | "rented";

export interface RealEstateListing {
  id: string;
  slug: string;
  kind: RealEstateKind;
  activity: RealEstateActivity;
  title: string;
  wilaya: string;
  commune?: string;
  /** Superficie en m², texte libre tel que déclaré (ex: "800" ou "800-1200
   *  selon découpage") — jamais une valeur devinée. */
  surface?: string;
  /** Prix de vente ou loyer selon `activity` — jamais les deux à la fois. */
  price: number | null;
  priceOnRequest: boolean;
  description: string;
  photos: string[];
  /** Vidéo illustrant le bien (optionnel), même convention que
   *  Machine.videoUrl / WantedListing.videoUrl. */
  videoUrl?: string | null;
  /** Disponibilité déclarée du bien, distincte du statut de modération —
   *  un bien "published" peut être temporairement indisponible sans pour
   *  autant changer de statut. */
  available: boolean;
  status: RealEstateStatus;
  isDemo: boolean;
  /** Référence au SellerProfile (lib/sellers.ts) propriétaire — même
   *  convention que Machine.sellerId/Part.sellerId, jamais un contact
   *  dupliqué pour le même numéro WhatsApp. */
  ownerId?: string | null;
  /** Conversation WhatsApp à l'origine de cette annonce, quand elle a été
   *  créée via la conversion d'une conversation (lib/commercialOperations.ts). */
  sourceConversationId?: string | null;
  createdAt: string;
}

export type RealEstateInput = {
  kind: RealEstateKind;
  activity: RealEstateActivity;
  title: string;
  wilaya: string;
  commune?: string;
  surface?: string;
  price: number | null;
  priceOnRequest: boolean;
  description: string;
  photos?: string[];
  videoUrl?: string | null;
  available?: boolean;
  status: RealEstateStatus;
  ownerId?: string | null;
  sourceConversationId?: string | null;
};

const COLLECTION = "realEstateListings";

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function uniqueSlug(base: string, existingSlugs: string[]): Promise<string> {
  let slug = base || "bien-industriel";
  let counter = 1;
  while (existingSlugs.includes(slug)) {
    slug = `${base || "bien-industriel"}-${counter++}`;
  }
  return slug;
}

function buildListing(id: string, slug: string, input: RealEstateInput, now: string): RealEstateListing {
  return {
    id,
    slug,
    kind: input.kind,
    activity: input.activity,
    title: input.title,
    wilaya: input.wilaya,
    commune: input.commune || undefined,
    surface: input.surface || undefined,
    price: input.price,
    priceOnRequest: input.priceOnRequest,
    description: input.description,
    photos: input.photos ?? [],
    videoUrl: input.videoUrl ?? null,
    available: input.available ?? true,
    status: input.status,
    isDemo: false,
    ownerId: input.ownerId ?? null,
    sourceConversationId: input.sourceConversationId ?? null,
    createdAt: now,
  };
}

// ---- Firestore-backed implementation (production) --------------------------

async function dbGetListings(): Promise<RealEstateListing[]> {
  const snap = await getFirestoreAdmin().collection(COLLECTION).orderBy("createdAt", "desc").get();
  return snap.docs.map((d) => d.data() as RealEstateListing);
}

async function dbAddListing(input: RealEstateInput): Promise<RealEstateListing> {
  const db = getFirestoreAdmin();
  const existing = await db.collection(COLLECTION).select("slug").get();
  const baseSlug = slugify(input.title);
  const slug = await uniqueSlug(baseSlug, existing.docs.map((d) => d.get("slug") as string));
  const ref = db.collection(COLLECTION).doc();
  const now = new Date().toISOString();
  const listing = buildListing(ref.id, slug, input, now);
  await ref.set(listing);
  return listing;
}

async function dbUpdateListing(id: string, patch: Partial<RealEstateInput>): Promise<RealEstateListing | null> {
  const db = getFirestoreAdmin();
  const ref = db.collection(COLLECTION).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return null;
  await ref.update({ ...patch });
  return (await ref.get()).data() as RealEstateListing;
}

async function dbDeleteListing(id: string): Promise<void> {
  await getFirestoreAdmin().collection(COLLECTION).doc(id).delete();
}

// ---- Ephemeral file-based fallback (local dev only — see machinesStore.ts
// for why this is NOT the production persistence: configure Firebase). -------

const DATA_DIR = path.join(os.tmpdir(), "jimi-real-estate-store");
const FILE = path.join(DATA_DIR, "real-estate.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, "[]", "utf-8");
  }
}

async function fileGetListings(): Promise<RealEstateListing[]> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return JSON.parse(raw) as RealEstateListing[];
  } catch {
    return [];
  }
}

async function fileSaveListings(listings: RealEstateListing[]) {
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(listings, null, 2), "utf-8");
}

async function fileAddListing(input: RealEstateInput): Promise<RealEstateListing> {
  const listings = await fileGetListings();
  const baseSlug = slugify(input.title);
  const slug = await uniqueSlug(baseSlug, listings.map((l) => l.slug));
  const now = new Date().toISOString();
  const listing = buildListing(randomUUID(), slug, input, now);
  listings.unshift(listing);
  await fileSaveListings(listings);
  return listing;
}

async function fileUpdateListing(id: string, patch: Partial<RealEstateInput>): Promise<RealEstateListing | null> {
  const listings = await fileGetListings();
  const index = listings.findIndex((l) => l.id === id);
  if (index === -1) return null;
  listings[index] = { ...listings[index], ...patch };
  await fileSaveListings(listings);
  return listings[index];
}

async function fileDeleteListing(id: string): Promise<void> {
  const listings = await fileGetListings();
  await fileSaveListings(listings.filter((l) => l.id !== id));
}

// ---- Public API -------------------------------------------------------

export async function getRealEstateListings(): Promise<RealEstateListing[]> {
  return isFirebaseConfigured() ? dbGetListings() : fileGetListings();
}

export async function getRealEstateListingById(id: string): Promise<RealEstateListing | null> {
  const listings = await getRealEstateListings();
  return listings.find((l) => l.id === id) ?? null;
}

/** Biens visibles publiquement : publiés ET disponibles — un bien vendu ou
 *  loué ne doit plus apparaître comme disponible sur le site public, mais
 *  reste consultable dans l'administration et l'historique du propriétaire. */
export async function getPublicRealEstateListings(): Promise<RealEstateListing[]> {
  const listings = await getRealEstateListings();
  return listings.filter((l) => l.status === "published" && l.available);
}

export async function getPublicRealEstateListingBySlug(slug: string): Promise<RealEstateListing | null> {
  const listings = await getPublicRealEstateListings();
  return listings.find((l) => l.slug === slug) ?? null;
}

export async function addRealEstateListing(input: RealEstateInput): Promise<RealEstateListing> {
  return isFirebaseConfigured() ? dbAddListing(input) : fileAddListing(input);
}

export async function updateRealEstateListing(
  id: string,
  patch: Partial<RealEstateInput>
): Promise<RealEstateListing | null> {
  return isFirebaseConfigured() ? dbUpdateListing(id, patch) : fileUpdateListing(id, patch);
}

export async function deleteRealEstateListing(id: string): Promise<void> {
  return isFirebaseConfigured() ? dbDeleteListing(id) : fileDeleteListing(id);
}
