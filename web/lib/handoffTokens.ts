import { randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";
import { getPublicMachineBySlug, getPublicPartBySlug } from "@/lib/data";

/**
 * Jeton de "handoff" site -> WhatsApp : créé quand un visiteur clique sur le
 * bouton flottant JIMI AI (voir components/JimiAiWidget.tsx), inclus dans le
 * message WhatsApp pré-rempli ("[ref:xxxxxxxxxx]"), puis consommé une seule
 * fois par le webhook (app/api/whatsapp/webhook/route.ts) quand le client
 * envoie ce message. Opaque et aléatoire — ne contient et n'expose AUCUN id
 * interne (ni Firestore, ni conversation, ni visiteur) : seul le contexte
 * qu'il référence est retourné à la consommation, jamais le détail de son
 * stockage.
 */

const TTL_MS = 15 * 60 * 1000; // 15 minutes
const TOKEN_HEX_LENGTH = 10; // 5 octets = 40 bits d'entropie, largement suffisant pour une fenêtre de 15 min à usage unique
export const HANDOFF_REF_PATTERN = /\[ref:([a-f0-9]{10})\]/i;

export interface HandoffContext {
  kind: "machine" | "part";
  slug: string;
  category?: string;
  /** Texte lisible (ex. "Haitian MA1200 (120T)") injecté comme simple note
   *  de contexte dans le prompt système — jamais affiché tel quel au client,
   *  jamais utilisé pour écraser une donnée de qualification déjà connue. */
  label: string;
}

interface HandoffTokenRecord {
  token: string;
  visitorId: string | null;
  context: HandoffContext | null;
  createdAt: string;
  expiresAt: string;
  consumed: boolean;
}

function generateToken(): string {
  return randomBytes(Math.ceil(TOKEN_HEX_LENGTH / 2))
    .toString("hex")
    .slice(0, TOKEN_HEX_LENGTH);
}

/** Déduit, à partir du chemin de page envoyé par le navigateur au moment du
 *  clic, la machine ou la pièce réellement consultée — retourne `null` pour
 *  toute page qui n'est pas une fiche produit, ou si l'élément référencé
 *  n'existe plus (jamais un contexte inventé ou périmé). Insensible au
 *  préfixe de langue (/ar, /en) ajouté par next-intl. */
async function resolvePageContext(pathname: string | undefined): Promise<HandoffContext | null> {
  if (!pathname) return null;
  const clean = pathname.replace(/^\/(ar|en)(?=\/|$)/, "") || "/";

  const machineMatch = clean.match(/^\/machines\/([^/?#]+)\/?$/);
  if (machineMatch) {
    const machine = await getPublicMachineBySlug(decodeURIComponent(machineMatch[1]));
    if (!machine) return null;
    return { kind: "machine", slug: machine.slug, label: `${machine.brand} ${machine.model} (${machine.tonnage}T)` };
  }

  const partMatch = clean.match(/^\/pieces-industrielles\/([^/?#]+)\/([^/?#]+)\/?$/);
  if (partMatch) {
    const [, category, slug] = partMatch;
    const part = await getPublicPartBySlug(decodeURIComponent(slug));
    if (!part || part.category !== category) return null;
    return { kind: "part", slug: part.slug, category: part.category, label: `${part.name} (réf. ${part.reference})` };
  }

  return null;
}

const COLLECTION = "handoffTokens";

// ---- Firestore-backed implementation (production) --------------------------

async function dbCreate(record: HandoffTokenRecord): Promise<void> {
  await getFirestoreAdmin().collection(COLLECTION).doc(record.token).set(record);
}

async function dbConsume(token: string): Promise<HandoffTokenRecord | null> {
  const db = getFirestoreAdmin();
  const ref = db.collection(COLLECTION).doc(token);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const record = snap.data() as HandoffTokenRecord;
  if (record.consumed) return null;
  await ref.update({ consumed: true });
  return record;
}

// ---- Ephemeral file-based fallback (local dev only) -----------------------

const DATA_DIR = path.join(os.tmpdir(), "jimi-handoff-tokens");
const FILE = path.join(DATA_DIR, "tokens.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, "[]", "utf-8");
  }
}

async function fileGetAll(): Promise<HandoffTokenRecord[]> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return JSON.parse(raw) as HandoffTokenRecord[];
  } catch {
    return [];
  }
}

async function fileCreate(record: HandoffTokenRecord): Promise<void> {
  const all = await fileGetAll();
  all.push(record);
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(all, null, 2), "utf-8");
}

async function fileConsume(token: string): Promise<HandoffTokenRecord | null> {
  const all = await fileGetAll();
  const index = all.findIndex((r) => r.token === token);
  if (index === -1) return null;
  const record = all[index];
  if (record.consumed) return null;
  all[index] = { ...record, consumed: true };
  await fs.writeFile(FILE, JSON.stringify(all, null, 2), "utf-8");
  return record;
}

// ---- Public API -------------------------------------------------------

/** Crée un jeton de handoff à usage unique (15 min). `visitorId` est
 *  l'identifiant anonyme de navigateur (voir components/JimiAiWidget.tsx) —
 *  jamais une identité personnelle, purement indicatif côté serveur. */
export async function createHandoffToken(params: {
  pathname?: string;
  visitorId?: string | null;
}): Promise<{ token: string; context: HandoffContext | null }> {
  const context = await resolvePageContext(params.pathname);
  const now = Date.now();
  const record: HandoffTokenRecord = {
    token: generateToken(),
    visitorId: params.visitorId?.trim().slice(0, 100) || null,
    context,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + TTL_MS).toISOString(),
    consumed: false,
  };
  if (isFirebaseConfigured()) {
    await dbCreate(record);
  } else {
    await fileCreate(record);
  }
  return { token: record.token, context };
}

/** Consomme un jeton de handoff : ne renvoie son contexte qu'une seule
 *  fois, uniquement s'il existe, n'a pas expiré et n'a jamais été consommé
 *  — sinon renvoie `null` silencieusement (jamais d'erreur : un jeton
 *  absent/expiré/déjà utilisé doit simplement retomber sur une conversation
 *  WhatsApp normale, sans contexte). */
export async function consumeHandoffToken(token: string): Promise<HandoffContext | null> {
  try {
    const record = isFirebaseConfigured() ? await dbConsume(token) : await fileConsume(token);
    if (!record) return null;
    if (new Date(record.expiresAt).getTime() < Date.now()) return null;
    return record.context;
  } catch (error) {
    console.error("Échec de la consommation d'un jeton de handoff :", error);
    return null;
  }
}
