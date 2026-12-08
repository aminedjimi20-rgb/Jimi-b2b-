import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";

/**
 * Déduplication des messages WhatsApp entrants par id Meta (wamid) — Meta
 * peut renvoyer le même webhook (timeout réseau, absence d'accusé 200 à
 * temps) ; sans cette protection, un même message produirait un double
 * enregistrement, une double réponse IA et une double alerte admin. Clé =
 * l'id de message lui-même (pas de contenu sensible), aucune date
 * d'expiration appliquée ici (volume faible, un id n'est jamais réutilisé
 * par Meta) — une purge périodique peut être ajoutée plus tard si le
 * volume le justifie, elle n'est pas nécessaire pour la correction.
 */

const COLLECTION = "processedWhatsappMessages";

async function dbWasProcessed(messageId: string): Promise<boolean> {
  const snap = await getFirestoreAdmin().collection(COLLECTION).doc(messageId).get();
  return snap.exists;
}

async function dbMarkProcessed(messageId: string): Promise<void> {
  await getFirestoreAdmin()
    .collection(COLLECTION)
    .doc(messageId)
    .set({ processedAt: new Date().toISOString() });
}

// ---- Ephemeral file-based fallback (local dev only) -----------------------

const DATA_DIR = path.join(os.tmpdir(), "jimi-webhook-dedup");
const FILE = path.join(DATA_DIR, "processed.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, "[]", "utf-8");
  }
}

async function fileGetAll(): Promise<string[]> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

async function fileWasProcessed(messageId: string): Promise<boolean> {
  return (await fileGetAll()).includes(messageId);
}

async function fileMarkProcessed(messageId: string): Promise<void> {
  const all = await fileGetAll();
  if (all.includes(messageId)) return;
  all.push(messageId);
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(all, null, 2), "utf-8");
}

// ---- Public API -------------------------------------------------------

/** Best-effort : une erreur de lecture (Firestore indisponible...) ne doit
 *  jamais bloquer le traitement d'un message réellement nouveau — renvoie
 *  `false` (traiter normalement) plutôt que de faire échouer le webhook. */
export async function wasAlreadyProcessed(messageId: string): Promise<boolean> {
  try {
    return isFirebaseConfigured() ? await dbWasProcessed(messageId) : await fileWasProcessed(messageId);
  } catch (error) {
    console.error("Échec de la vérification de déduplication webhook :", error);
    return false;
  }
}

export async function markProcessed(messageId: string): Promise<void> {
  try {
    if (isFirebaseConfigured()) await dbMarkProcessed(messageId);
    else await fileMarkProcessed(messageId);
  } catch (error) {
    console.error("Échec de l'enregistrement de déduplication webhook :", error);
  }
}
