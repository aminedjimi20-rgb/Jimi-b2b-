import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";

/**
 * Journal des tentatives d'alerte WhatsApp admin (lib/adminAlerts.ts,
 * lib/notifications.ts) — avant ce fichier, un échec d'envoi (numéro admin
 * non autorisé côté Meta, token expiré, fenêtre de conversation fermée...)
 * finissait uniquement en `console.error` côté serveur Vercel : invisible
 * pour l'admin, qui ne pouvait pas savoir qu'une alerte avait échoué sans
 * aller lire les logs de la fonction. Chaque tentative (succès ou échec)
 * est désormais enregistrée ici, avec le wamid Meta réel en cas de succès
 * (jamais une réussite supposée depuis un simple 200, voir
 * lib/whatsapp.ts), et le code HTTP + corps d'erreur Meta en cas d'échec.
 *
 * Best-effort comme le reste de la chaîne d'alerte : un échec d'écriture
 * dans ce journal ne doit jamais faire planter l'appelant ni empêcher le
 * traitement normal du message client.
 */

export interface AdminAlertLogEntry {
  id: string;
  createdAt: string;
  reason: string;
  to: string;
  success: boolean;
  metaMessageId?: string;
  errorMessage?: string;
  /** true si l'envoi n'a même pas été tenté (ex. ADMIN_ALERT_PHONE non
   *  configuré) — distinct d'un échec réel côté Meta (`success: false` sans
   *  `skipped`), pour répondre précisément à "l'envoi a-t-il seulement été
   *  déclenché ?". */
  skipped?: boolean;
  httpStatus?: number;
  metaErrorCode?: number;
  /** Statut de livraison réel rapporté par Meta de façon ASYNCHRONE, via le
   *  callback webhook `value.statuses[]` (app/api/whatsapp/webhook/route.ts)
   *  — distinct de `success`, qui ne reflète que l'acceptation synchrone de
   *  l'envoi par le Graph API (un wamid réel peut très bien être renvoyé
   *  pour un message ensuite rapporté `failed` par ce callback). Absent tant
   *  qu'aucun callback de statut n'a encore été reçu pour ce wamid. */
  deliveryStatus?: "sent" | "delivered" | "read" | "failed";
  /** Détail Meta de l'échec de livraison asynchrone (code + message), rempli
   *  uniquement quand `deliveryStatus === "failed"`. */
  deliveryErrorCode?: number;
  deliveryErrorMessage?: string;
  deliveryStatusUpdatedAt?: string;
}

const COLLECTION = "adminAlertLog";
const MAX_ENTRIES = 50;

async function dbRecord(entry: AdminAlertLogEntry): Promise<void> {
  await getFirestoreAdmin().collection(COLLECTION).doc(entry.id).set(entry);
}

async function dbGetRecent(limit: number): Promise<AdminAlertLogEntry[]> {
  const snap = await getFirestoreAdmin()
    .collection(COLLECTION)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((doc) => doc.data() as AdminAlertLogEntry);
}

async function dbUpdateDeliveryStatus(
  metaMessageId: string,
  patch: Pick<AdminAlertLogEntry, "deliveryStatus" | "deliveryErrorCode" | "deliveryErrorMessage" | "deliveryStatusUpdatedAt">
): Promise<boolean> {
  const snap = await getFirestoreAdmin()
    .collection(COLLECTION)
    .where("metaMessageId", "==", metaMessageId)
    .limit(1)
    .get();
  if (snap.empty) return false;
  await snap.docs[0].ref.update({ ...patch });
  return true;
}

// ---- Ephemeral file-based fallback (local dev only) -----------------------

const DATA_DIR = path.join(os.tmpdir(), "jimi-admin-alert-log");
const FILE = path.join(DATA_DIR, "entries.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, "[]", "utf-8");
  }
}

async function fileGetAll(): Promise<AdminAlertLogEntry[]> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return JSON.parse(raw) as AdminAlertLogEntry[];
  } catch {
    return [];
  }
}

async function fileRecord(entry: AdminAlertLogEntry): Promise<void> {
  const all = await fileGetAll();
  all.unshift(entry);
  // Jamais une croissance illimitée du fichier local (store de dev
  // seulement) — Firestore n'a pas besoin de cette troncature manuelle,
  // voir la requête triée + limitée ci-dessus pour la lecture.
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(all.slice(0, MAX_ENTRIES), null, 2), "utf-8");
}

async function fileUpdateDeliveryStatus(
  metaMessageId: string,
  patch: Pick<AdminAlertLogEntry, "deliveryStatus" | "deliveryErrorCode" | "deliveryErrorMessage" | "deliveryStatusUpdatedAt">
): Promise<boolean> {
  const all = await fileGetAll();
  const index = all.findIndex((entry) => entry.metaMessageId === metaMessageId);
  if (index === -1) return false;
  all[index] = { ...all[index], ...patch };
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(all, null, 2), "utf-8");
  return true;
}

// ---- Public API -------------------------------------------------------

/** Best-effort : ne doit jamais faire échouer l'appelant (voir le
 *  commentaire en tête de fichier). */
export async function recordAdminAlertAttempt(
  entry: Omit<AdminAlertLogEntry, "id" | "createdAt">
): Promise<void> {
  const full: AdminAlertLogEntry = {
    ...entry,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  try {
    if (isFirebaseConfigured()) await dbRecord(full);
    else await fileRecord(full);
  } catch (error) {
    console.error("Échec de l'enregistrement du journal d'alertes admin :", error);
  }
}

/** Met à jour l'entrée du journal correspondant à ce wamid avec le statut de
 *  livraison ASYNCHRONE réel rapporté par Meta (webhook `statuses`, voir
 *  app/api/whatsapp/webhook/route.ts) — c'est la seule façon de savoir si un
 *  envoi accepté par Meta (wamid réel, `success: true`) a réellement atteint
 *  le téléphone du destinataire, Meta pouvant accepter un envoi puis
 *  rapporter son échec plus tard (ex. code 131047, fenêtre fermée). Renvoie
 *  false si aucune entrée ne correspond à ce wamid (ex. statut d'un message
 *  envoyé par l'IA à un client, jamais journalisé ici) — pas une erreur,
 *  simplement rien à mettre à jour.
 *
 *  Best-effort comme le reste de ce fichier : un échec de mise à jour ne
 *  doit jamais faire échouer le traitement du webhook. */
export async function updateAdminAlertDeliveryStatus(
  metaMessageId: string,
  status: "sent" | "delivered" | "read" | "failed",
  error?: { code?: number; message?: string }
): Promise<boolean> {
  const patch = {
    deliveryStatus: status,
    deliveryErrorCode: error?.code,
    deliveryErrorMessage: error?.message,
    deliveryStatusUpdatedAt: new Date().toISOString(),
  };
  try {
    if (isFirebaseConfigured()) return await dbUpdateDeliveryStatus(metaMessageId, patch);
    return await fileUpdateDeliveryStatus(metaMessageId, patch);
  } catch (error) {
    console.error("Échec de la mise à jour du statut de livraison d'une alerte admin :", error);
    return false;
  }
}

/** Les N tentatives les plus récentes (succès et échecs), les plus
 *  récentes en premier — utilisé par le dashboard admin pour afficher les
 *  échecs récents sans avoir à consulter les logs Vercel. */
export async function getRecentAdminAlertAttempts(limit = 10): Promise<AdminAlertLogEntry[]> {
  try {
    if (isFirebaseConfigured()) return await dbGetRecent(limit);
    return (await fileGetAll()).slice(0, limit);
  } catch (error) {
    console.error("Échec de la lecture du journal d'alertes admin :", error);
    return [];
  }
}
