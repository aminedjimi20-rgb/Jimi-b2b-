import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { randomUUID } from "crypto";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";

/**
 * Journal des transactions financières RÉELLES de JIMI Industrie — jamais
 * déduit automatiquement du prix affiché sur une annonce (une annonce
 * publiée n'est pas une vente). Chaque enregistrement est une saisie
 * explicite de l'admin, avec un montant, une date et un statut confirmé —
 * voir lib/financialStats.ts pour les deux indicateurs calculés à partir de
 * ce journal (jamais mélangés) :
 *
 * - "sale"    -> indicateur A, "Valeur des transactions" : machines,
 *                pièces, équipements et biens immobiliers VENDUS via la
 *                plateforme (location immobilière incluse, au loyer réel).
 * - "revenue" -> indicateur B, "Chiffre d'affaires JIMI" : argent que JIMI
 *                Industrie gagne elle-même (prestations, rénovation,
 *                maintenance, interventions, commissions...) — jamais le
 *                prix total d'une machine vendue pour un tiers.
 */

export type TransactionKind = "sale" | "revenue";

export type TransactionCategory =
  // kind === "sale"
  | "machine"
  | "part"
  | "real_estate_sale"
  | "real_estate_rental"
  // kind === "revenue"
  | "service"
  | "renovation"
  | "maintenance"
  | "intervention"
  | "commission"
  | "other_revenue";

export const SALE_CATEGORIES: TransactionCategory[] = ["machine", "part", "real_estate_sale", "real_estate_rental"];
export const REVENUE_CATEGORIES: TransactionCategory[] = [
  "service",
  "renovation",
  "maintenance",
  "intervention",
  "commission",
  "other_revenue",
];

export interface Transaction {
  id: string;
  kind: TransactionKind;
  category: TransactionCategory;
  /** Montant réel en dinars algériens — jamais déduit du prix d'une
   *  annonce, toujours saisi explicitement par l'admin pour une vente
   *  effectivement confirmée. */
  amount: number;
  /** Date réelle de la transaction (ISO, YYYY-MM-DD) — distincte de
   *  createdAt (date de saisie dans le système, qui peut être postérieure). */
  date: string;
  /** Référence libre de l'annonce ou de la prestation (ex: "Haitian MA1200
   *  — réf. mach-412", "Rénovation presse Client X") — toujours saisie,
   *  jamais inventée si l'historique manque. */
  reference: string;
  /** Lien optionnel vers l'enregistrement réel (machine/pièce/bien), pour
   *  naviguer depuis l'historique — jamais indispensable : une transaction
   *  historique sans enregistrement correspondant reste valide. */
  relatedCollection?: "machines" | "parts" | "realEstate" | null;
  relatedId?: string | null;
  notes?: string | null;
  createdAt: string;
}

export type TransactionInput = Omit<Transaction, "id" | "createdAt">;
export type TransactionPatch = Partial<TransactionInput>;

/** Levée par addTransaction() quand une transaction "sale" existe déjà pour
 *  le même (relatedCollection, relatedId) — anti-double-comptage : un même
 *  bien vendu ne doit jamais alimenter l'indicateur A deux fois. */
export class DuplicateTransactionError extends Error {
  constructor(public readonly existing: Transaction) {
    super("Une transaction de vente existe déjà pour cet enregistrement.");
    this.name = "DuplicateTransactionError";
  }
}

const COLLECTION = "transactions";

function buildTransaction(id: string, input: TransactionInput, now: string): Transaction {
  return {
    id,
    kind: input.kind,
    category: input.category,
    amount: input.amount,
    date: input.date,
    reference: input.reference,
    relatedCollection: input.relatedCollection ?? null,
    relatedId: input.relatedId ?? null,
    notes: input.notes ?? null,
    createdAt: now,
  };
}

// ---- Firestore-backed implementation (production) --------------------------

async function dbGetTransactions(): Promise<Transaction[]> {
  const snap = await getFirestoreAdmin().collection(COLLECTION).orderBy("date", "desc").get();
  return snap.docs.map((d) => d.data() as Transaction);
}

async function dbAddTransaction(input: TransactionInput): Promise<Transaction> {
  const db = getFirestoreAdmin();
  const ref = db.collection(COLLECTION).doc();
  const now = new Date().toISOString();
  const transaction = buildTransaction(ref.id, input, now);
  await ref.set(transaction);
  return transaction;
}

async function dbUpdateTransaction(id: string, patch: TransactionPatch): Promise<Transaction | null> {
  const db = getFirestoreAdmin();
  const ref = db.collection(COLLECTION).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return null;
  await ref.update({ ...patch });
  return (await ref.get()).data() as Transaction;
}

async function dbDeleteTransaction(id: string): Promise<void> {
  await getFirestoreAdmin().collection(COLLECTION).doc(id).delete();
}

// ---- Ephemeral file-based fallback (local dev only — see machinesStore.ts
// for why this is NOT the production persistence: configure Firebase). -------

const DATA_DIR = path.join(os.tmpdir(), "jimi-transactions-store");
const FILE = path.join(DATA_DIR, "transactions.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, "[]", "utf-8");
  }
}

async function fileGetTransactions(): Promise<Transaction[]> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return (JSON.parse(raw) as Transaction[]).sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

async function fileSaveTransactions(transactions: Transaction[]) {
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(transactions, null, 2), "utf-8");
}

async function fileAddTransaction(input: TransactionInput): Promise<Transaction> {
  const transactions = await fileGetTransactions();
  const now = new Date().toISOString();
  const transaction = buildTransaction(randomUUID(), input, now);
  transactions.unshift(transaction);
  await fileSaveTransactions(transactions);
  return transaction;
}

async function fileUpdateTransaction(id: string, patch: TransactionPatch): Promise<Transaction | null> {
  const transactions = await fileGetTransactions();
  const index = transactions.findIndex((t) => t.id === id);
  if (index === -1) return null;
  transactions[index] = { ...transactions[index], ...patch };
  await fileSaveTransactions(transactions);
  return transactions[index];
}

async function fileDeleteTransaction(id: string): Promise<void> {
  const transactions = await fileGetTransactions();
  await fileSaveTransactions(transactions.filter((t) => t.id !== id));
}

// ---- Public API -------------------------------------------------------

export async function getTransactions(): Promise<Transaction[]> {
  return isFirebaseConfigured() ? dbGetTransactions() : fileGetTransactions();
}

export async function getTransactionById(id: string): Promise<Transaction | null> {
  const transactions = await getTransactions();
  return transactions.find((t) => t.id === id) ?? null;
}

export async function addTransaction(input: TransactionInput): Promise<Transaction> {
  if (input.kind === "sale" && input.relatedCollection && input.relatedId) {
    const existing = await getTransactions();
    const duplicate = existing.find(
      (t) => t.kind === "sale" && t.relatedCollection === input.relatedCollection && t.relatedId === input.relatedId
    );
    if (duplicate) throw new DuplicateTransactionError(duplicate);
  }
  return isFirebaseConfigured() ? dbAddTransaction(input) : fileAddTransaction(input);
}

export async function updateTransaction(id: string, patch: TransactionPatch): Promise<Transaction | null> {
  return isFirebaseConfigured() ? dbUpdateTransaction(id, patch) : fileUpdateTransaction(id, patch);
}

export async function deleteTransaction(id: string): Promise<void> {
  return isFirebaseConfigured() ? dbDeleteTransaction(id) : fileDeleteTransaction(id);
}
