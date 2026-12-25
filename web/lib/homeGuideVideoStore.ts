import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { getFirestoreAdmin, isFirebaseConfigured } from "@/lib/firebaseAdmin";

/** Vidéos "Guide du site" affichées dans une fenêtre à la première visite
 *  de la page d'accueil — une vidéo distincte par langue (ar/fr/en),
 *  envoyée par l'admin depuis la galerie de son téléphone. Distinct de
 *  HomeVideo (lib/homeVideoStore.ts), qui reste une seule vidéo inline
 *  affichée après les 3 cartes, sans popup ni notion de langue. Si la
 *  langue active du visiteur n'a pas de vidéo configurée, la fenêtre ne
 *  s'affiche simplement pas pour lui (pas de repli vers une autre langue). */
export type HomeGuideLocale = "ar" | "fr" | "en";

export interface HomeGuideVideos {
  ar: string | null;
  fr: string | null;
  en: string | null;
}

const EMPTY: HomeGuideVideos = { ar: null, fr: null, en: null };
const DOC_PATH = ["settings", "homeGuideVideos"] as const;

// ---- Firestore-backed implementation (production) --------------------------

async function dbGetHomeGuideVideos(): Promise<HomeGuideVideos> {
  const snap = await getFirestoreAdmin().collection(DOC_PATH[0]).doc(DOC_PATH[1]).get();
  if (!snap.exists) return { ...EMPTY };
  return { ...EMPTY, ...(snap.data() as Partial<HomeGuideVideos>) };
}

async function dbSetHomeGuideVideos(value: HomeGuideVideos): Promise<void> {
  await getFirestoreAdmin().collection(DOC_PATH[0]).doc(DOC_PATH[1]).set(value);
}

// ---- Ephemeral file-based fallback (local dev only — see machinesStore.ts
// for why this is not the production fix) -----------------------------

const DATA_DIR = path.join(os.tmpdir(), "jimi-home-guide-video-store");
const FILE = path.join(DATA_DIR, "homeGuideVideos.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(FILE);
  } catch {
    await fs.writeFile(FILE, JSON.stringify(EMPTY, null, 2), "utf-8");
  }
}

async function fileGetHomeGuideVideos(): Promise<HomeGuideVideos> {
  try {
    await ensureStore();
    const raw = await fs.readFile(FILE, "utf-8");
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<HomeGuideVideos>) };
  } catch {
    return { ...EMPTY };
  }
}

async function fileSetHomeGuideVideos(value: HomeGuideVideos): Promise<void> {
  await ensureStore();
  await fs.writeFile(FILE, JSON.stringify(value, null, 2), "utf-8");
}

// ---- Public API -------------------------------------------------------

export async function getHomeGuideVideos(): Promise<HomeGuideVideos> {
  return isFirebaseConfigured() ? dbGetHomeGuideVideos() : fileGetHomeGuideVideos();
}

/** Fusionne avec les valeurs existantes — un appel ne renseignant qu'une
 *  langue ne doit jamais effacer les autres. */
export async function setHomeGuideVideos(patch: Partial<HomeGuideVideos>): Promise<HomeGuideVideos> {
  const current = await getHomeGuideVideos();
  const next: HomeGuideVideos = { ...current, ...patch };
  if (isFirebaseConfigured()) await dbSetHomeGuideVideos(next);
  else await fileSetHomeGuideVideos(next);
  return next;
}
