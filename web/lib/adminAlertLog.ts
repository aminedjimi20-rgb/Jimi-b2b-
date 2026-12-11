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
