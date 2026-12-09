import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { randomUUID } from "crypto";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";

/**
 * Propositions d'"opérations commerciales" détectées dans une conversation
 * (voir lib/ai/operationExtraction.ts) et en attente de validation humaine
 * avant toute création réelle dans Machines/Pièces/Recherches/Leads —
 * jamais une publication automatique (voir lib/commercialOperations.ts
 * confirmOperation(), qui route vers les stores existants seulement sur
 * action explicite de l'admin).
 */

export type OperationKind =
  | "sell_machine"
  | "buy_machine"
  | "sell_part"
  | "buy_part"
  | "service"
  // Le client POSSÈDE et propose un bien (terrain/usine/hangar/local) à la
  // vente ou à la location — jamais mélangé avec buy_real_estate ci-dessous.
  | "real_estate"
  // Le client CHERCHE à acheter ou louer un bien — symétrique de
  // buy_machine/buy_part, routé vers les recherches publiées (catégorie
  // "immobilier"), jamais vers le catalogue des biens proposés.
  | "buy_real_estate"
  | "other";
export type OperationStatus = "proposed" | "created" | "ignored";

export interface OperationFields {
  brand: string;
  model: string;
  partReference: string;
  machineType: string;
  /** Capacité/tonnage explicitement demandé par le client — jamais écrasé
   *  par detectedTonnageFromPhoto, voir lib/ai/agent.ts pour la même règle
   *  appliquée à la conversation live. */
  requestedTonnage: string;
  /** Capacité/tonnage lu par l'IA sur une photo de la conversation. */
  detectedTonnageFromPhoto: string;
  /** Valeur retenue pour la création réelle — à renseigner/confirmer par
   *  l'admin (jamais déduite automatiquement) quand requestedTonnage et
   *  detectedTonnageFromPhoto sont tous deux vides, ou divergent. */
  tonnage: string;
  condition: "neuf" | "occasion" | "non precise";
  location: string;
  quantity: string;
  price: string;
  description: string;
  issueDescription: string;
  /** Titre court pour une annonce "Recherché" (buy_machine/buy_part). */
  title: string;
  /** Type de bien pour "real_estate" (terrain/usine/hangar/local/atelier/
   *  autre) — jamais réutilisé pour une machine ou une pièce, voir
   *  machineType/partReference qui restent dédiés aux biens physiques. */
  propertyKind: string;
  /** Superficie déclarée, texte libre (ex: "800 m²") — pour "real_estate"
   *  uniquement. */
  surface: string;
  /** Vente ou location — pour "real_estate"/"buy_real_estate", mais aussi
   *  "sell_machine"/"buy_machine"/"sell_part"/"buy_part" (une machine ou
   *  une pièce peut aussi être proposée/recherchée en location, pas
   *  seulement à la vente) ; distinct de `condition` (neuf/occasion). */
  activity: "vente" | "location" | "non precise";
}

export function emptyOperationFields(): OperationFields {
  return {
    brand: "",
    model: "",
    partReference: "",
    machineType: "",
    requestedTonnage: "",
    detectedTonnageFromPhoto: "",
    tonnage: "",
    condition: "non precise",
    location: "",
    quantity: "",
    price: "",
    description: "",
    issueDescription: "",
    title: "",
    propertyKind: "",
    surface: "",
    activity: "non precise",
  };
}

export interface DuplicateMatch {
  collection: "machines" | "parts" | "wantedListings" | "leads" | "realEstate";
  id: string;
  label: string;
}

export interface CommercialOperation {
  id: string;
  conversationId: string;
  contactPhone: string;
  contactName: string | null;
  kind: OperationKind;
  status: OperationStatus;
  fields: OperationFields;
  /** Champs que l'IA a identifiés comme non confirmés/incertains — sert à
   *  les mettre en évidence dans la carte de validation (jamais une
   *  information inventée pour les combler). */
  missingFields: string[];
  /** Toutes les photos de la conversation, proposées comme candidates —
   *  l'admin choisit lesquelles utiliser réellement via `selectedPhotos`. */
  photos: string[];
  selectedPhotos: string[];
  possibleDuplicate: DuplicateMatch | null;
  /** Élément réellement créé une fois confirmé (voir confirmOperation). */
  resultRef: { collection: DuplicateMatch["collection"]; id: string } | null;
  createdAt: string;
  updatedAt: string;
}

export type NewOperationInput = Omit<
  CommercialOperation,
  "id" | "status" | "resultRef" | "createdAt" | "updatedAt" | "selectedPhotos"
> & { selectedPhotos?: string[] };

const COLLECTION = "commercialOperations";

function buildOperation(id: string, input: NewOperationInput, now: string): CommercialOperation {
  return {
    id,
    conversationId: input.conversationId,
    contactPhone: input.contactPhone,
    contactName: input.contactName,
    kind: input.kind,
    status: "proposed",
    fields: input.fields,
    missingFields: input.missingFields,
    photos: input.photos,
    selectedPhotos: input.selectedPhotos ?? input.photos,
    possibleDuplicate: input.possibleDuplicate,
    resultRef: null,
    createdAt: now,
    updatedAt: now,
  };
}

export type OperationPatch = Partial<
  Pick<CommercialOperation, "fields" | "selectedPhotos" | "status" | "resultRef">
>;

// ---- Firestore-backed implementation (production) --------------------------

async function dbGetByConversation(conversationId: string): Promise<CommercialOperation[]> {
  const snap = await getFirestoreAdmin()
    .collection(COLLECTION)
    .where("conversationId", "==", conversationId)
    .get();
  return snap.docs.map((d) => d.data() as CommercialOperation).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function dbGetAll(): Promise<CommercialOperation[]> {
  const snap = await getFirestoreAdmin().collection(COLLECTION).orderBy("createdAt", "desc").get();
  return snap.docs.map((d) => d.data() as CommercialOperation);
}

async function dbGetById(id: string): Promise<CommercialOperation | null> {
  const snap = await getFirestoreAdmin().collection(COLLECTION).doc(id).get();
  return snap.exists ? (snap.data() as CommercialOperation) : null;
}

async function dbReplaceProposedForConversation(
  conversationId: string,
  inputs: NewOperationInput[]
): Promise<CommercialOperation[]> {
  const db = getFirestoreAdmin();
  const existing = await dbGetByConversation(conversationId);
  const batch = db.batch();
  for (const op of existing) {
    if (op.status === "proposed") batch.delete(db.collection(COLLECTION).doc(op.id));
  }
  const now = new Date().toISOString();
  const created: CommercialOperation[] = [];
  for (const input of inputs) {
    const ref = db.collection(COLLECTION).doc();
    const operation = buildOperation(ref.id, input, now);
    batch.set(ref, operation);
    created.push(operation);
  }
  await batch.commit();
  const kept = existing.filter((op) => op.status !== "proposed");
  return [...kept, ...created].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function dbUpdate(id: string, patch: OperationPatch): Promise<CommercialOperation | null> {
  const db = getFirestoreAdmin();
  const ref = db.collection(COLLECTION).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const current = snap.data() as CommercialOperation;
  const next: CommercialOperation = {
    ...current,
    ...patch,
    fields: patch.fields ? { ...current.fields, ...patch.fields } : current.fields,
    updatedAt: new Date().toISOString(),
  };
  await ref.set(next);
  return next;
}

// ---- Ephemeral file-based fallback (local dev only) -----------------------

const DATA_DIR = path.join(os.tmpdir(), "jimi-commercial-operations-store");
const FILE = path.join(DATA_DIR, "operations.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, "[]", "utf-8");
  }
}

async function fileGetAll(): Promise<CommercialOperation[]> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return JSON.parse(raw) as CommercialOperation[];
  } catch {
    return [];
  }
}

async function fileSaveAll(all: CommercialOperation[]) {
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(all, null, 2), "utf-8");
}

async function fileGetByConversation(conversationId: string): Promise<CommercialOperation[]> {
  const all = await fileGetAll();
  return all
    .filter((op) => op.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function fileGetById(id: string): Promise<CommercialOperation | null> {
  const all = await fileGetAll();
  return all.find((op) => op.id === id) ?? null;
}

async function fileReplaceProposedForConversation(
  conversationId: string,
  inputs: NewOperationInput[]
): Promise<CommercialOperation[]> {
  const all = await fileGetAll();
  const kept = all.filter((op) => !(op.conversationId === conversationId && op.status === "proposed"));
  const now = new Date().toISOString();
  const created = inputs.map((input) => buildOperation(randomUUID(), input, now));
  const next = [...kept, ...created];
  await fileSaveAll(next);
  return next
    .filter((op) => op.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function fileUpdate(id: string, patch: OperationPatch): Promise<CommercialOperation | null> {
  const all = await fileGetAll();
  const index = all.findIndex((op) => op.id === id);
  if (index === -1) return null;
  const current = all[index];
  const next: CommercialOperation = {
    ...current,
    ...patch,
    fields: patch.fields ? { ...current.fields, ...patch.fields } : current.fields,
    updatedAt: new Date().toISOString(),
  };
  all[index] = next;
  await fileSaveAll(all);
  return next;
}

// ---- Public API -------------------------------------------------------

export async function getOperationsByConversation(conversationId: string): Promise<CommercialOperation[]> {
  return isFirebaseConfigured() ? dbGetByConversation(conversationId) : fileGetByConversation(conversationId);
}

export async function getAllOperations(): Promise<CommercialOperation[]> {
  return isFirebaseConfigured() ? dbGetAll() : fileGetAll();
}

export async function getOperationById(id: string): Promise<CommercialOperation | null> {
  return isFirebaseConfigured() ? dbGetById(id) : fileGetById(id);
}

/** Remplace, pour une conversation donnée, toutes les propositions encore
 *  "proposed" (jamais décidées) par un nouveau lot fraîchement extrait —
 *  les opérations déjà "created" ou "ignored" ne sont JAMAIS touchées :
 *  relancer l'analyse après une conversion partielle reprend exactement là
 *  où l'admin s'était arrêté. */
export async function replaceProposedOperations(
  conversationId: string,
  inputs: NewOperationInput[]
): Promise<CommercialOperation[]> {
  return isFirebaseConfigured()
    ? dbReplaceProposedForConversation(conversationId, inputs)
    : fileReplaceProposedForConversation(conversationId, inputs);
}

export async function updateOperation(id: string, patch: OperationPatch): Promise<CommercialOperation | null> {
  return isFirebaseConfigured() ? dbUpdate(id, patch) : fileUpdate(id, patch);
}

export type ConversionStatus =
  | "not_processed"
  | "extracted"
  | "pending_review"
  | "partially_converted"
  | "converted";

/** Dérive l'indicateur de statut de conversion d'une conversation
 *  (section Dashboard) à partir de ses opérations + de ce que l'IA a déjà
 *  extrait en direct pendant la conversation (qualification/résumé) —
 *  jamais stocké séparément, toujours recalculé pour ne jamais désynchroniser
 *  l'indicateur de la réalité des opérations. */
export function computeConversionStatus(
  operations: CommercialOperation[],
  hasLiveExtraction: boolean
): ConversionStatus {
  if (operations.length === 0) return hasLiveExtraction ? "extracted" : "not_processed";
  const anyProposed = operations.some((op) => op.status === "proposed");
  const anyCreated = operations.some((op) => op.status === "created");
  if (!anyProposed) return "converted";
  return anyCreated ? "partially_converted" : "pending_review";
}
