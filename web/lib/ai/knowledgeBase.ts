import { getPublicMachines, getPublicParts, type PublicMachine } from "@/lib/data";
import { getBusinessInfo } from "@/lib/businessInfoStore";
import { searchMachines, searchParts } from "@/lib/catalogSearch";
import type { Part, PartCategory } from "@/lib/types";

// Caps how many catalogue items are serialized into the prompt — keeps
// token cost bounded even if the catalogue grows large. The AI is told the
// list may be partial and to say so rather than claim exhaustiveness.
const MAX_MACHINES = 40;
const MAX_PARTS_PER_CATEGORY = 20;

const PART_CATEGORY_LABELS: Record<PartCategory, string> = {
  electrique: "Pièces électriques",
  electronique: "Pièces électroniques",
  hydraulique: "Pièces hydrauliques",
  mecanique: "Pièces mécaniques",
  automatisme: "Automatisme industriel",
  "plc-hmi": "PLC / HMI",
  variateurs: "Variateurs",
  "servo-moteurs": "Servo moteurs",
  moules: "Moules",
  autre: "Autres pièces",
};

export function formatPrice(price: number | null, priceOnRequest: boolean): string {
  if (priceOnRequest || price == null) return "prix sur demande";
  return `${price.toLocaleString("fr-FR")} DA`;
}

export interface KnowledgeBase {
  /** Texte injecté dans le prompt système. */
  text: string;
  /** EXACTEMENT les machines (status "published") listées dans `text`, avec
   *  le même plafond (MAX_MACHINES) — sert de référentiel pour vérifier,
   *  après coup, que les "matchedProducts" renvoyés par l'IA correspondent
   *  à des machines réellement présentes au même instant (voir
   *  lib/ai/agent.ts), jamais une simple confiance dans le prompt. */
  machines: PublicMachine[];
  /** Idem pour les pièces (toutes catégories confondues, même plafond par
   *  catégorie que dans `text`). */
  parts: Part[];
}

/** Construit un résumé texte compact du catalogue + des informations
 *  commerciales, destiné à être injecté dans le prompt système de l'IA,
 *  ainsi que les listes machines/pièces exactement utilisées pour ce
 *  texte. C'est la SEULE source d'information factuelle autorisée pour
 *  l'IA — elle ne doit jamais répondre à partir d'autre chose que ce
 *  texte, et chaque "correspondance catalogue" qu'elle identifie est
 *  revérifiée par le code contre ces mêmes listes (jamais une simple
 *  confiance dans la sortie du modèle).
 *
 *  `searchQuery` (typiquement le dernier message du client) déclenche en
 *  plus une recherche déterministe sur le catalogue COMPLET (lib/catalogSearch.ts),
 *  présentée en tête de prompt — une référence précise (ex. "SSR-40LA")
 *  reste ainsi trouvable même si elle n'apparaît pas dans l'aperçu plafonné
 *  ci-dessous, et ses correspondances rejoignent `machines`/`parts` pour que
 *  la vérification de "matchedProducts" les accepte aussi. */
export async function buildKnowledgeBase(searchQuery?: string): Promise<KnowledgeBase> {
  const [allMachines, allParts, businessInfo] = await Promise.all([
    getPublicMachines(),
    getPublicParts(),
    getBusinessInfo(),
  ]);

  const sections: string[] = [];

  // --- Correspondances probables pour la demande actuelle (hors plafond) ---
  const searchedMachines = searchQuery ? searchMachines(searchQuery, allMachines) : [];
  const searchedParts = searchQuery ? searchParts(searchQuery, allParts) : [];
  if (searchedMachines.length > 0 || searchedParts.length > 0) {
    const lines = [
      ...searchedMachines.map(
        (m) =>
          `- [MACHINE] ${m.brand} ${m.model}, ${m.tonnage}T, année ${m.year}, ${formatPrice(m.price, m.priceOnRequest)} [slug: ${m.slug}]`
      ),
      ...searchedParts.map(
        (p) =>
          `- [PIÈCE] ${p.name} (réf. ${p.reference})${p.brand ? `, marque ${p.brand}` : ""} — ${formatPrice(p.price, p.priceOnRequest)} [slug: ${p.slug}, catégorie: ${p.category}]`
      ),
    ];
    sections.push(
      "CORRESPONDANCE(S) PROBABLE(S) POUR LA DEMANDE ACTUELLE DU CLIENT (déjà recherchées pour toi dans tout le catalogue, y compris au-delà de l'aperçu ci-dessous — vérifie si l'une correspond vraiment avant de répondre) :\n" +
        lines.join("\n")
    );
  }

  // --- Machines ---
  const availableMachines = allMachines.filter((m) => m.status === "published").slice(0, MAX_MACHINES);
  if (availableMachines.length > 0) {
    sections.push(
      "MACHINES DISPONIBLES (catalogue actuel — liste possiblement partielle) :\n" +
        availableMachines
          .map(
            (m) =>
              `- ${m.brand} ${m.model}, ${m.tonnage}T, année ${m.year}, entraînement ${m.drive}, wilaya ${m.wilaya}, ${formatPrice(m.price, m.priceOnRequest)} [slug: ${m.slug}]`
          )
          .join("\n")
    );
  } else {
    sections.push("MACHINES DISPONIBLES : aucune machine publiée actuellement dans le catalogue.");
  }

  // --- Parts / Moules by category ---
  const categories = Object.keys(PART_CATEGORY_LABELS) as PartCategory[];
  const availableParts: Part[] = [];
  for (const category of categories) {
    const items = allParts.filter((p) => p.category === category).slice(0, MAX_PARTS_PER_CATEGORY);
    if (items.length === 0) continue;
    availableParts.push(...items);
    sections.push(
      `${PART_CATEGORY_LABELS[category].toUpperCase()} DISPONIBLES :\n` +
        items
          .map((p) => {
            const brandModel = [p.brand, p.model].filter(Boolean).join(" ");
            const details = [
              brandModel && `marque/modèle ${brandModel}`,
              `état ${p.condition}`,
              p.wilaya && `wilaya ${p.wilaya}`,
              formatPrice(p.price, p.priceOnRequest),
            ].filter(Boolean);
            return `- ${p.name} (réf. ${p.reference}), ${details.join(", ")} [slug: ${p.slug}, catégorie: ${category}]`;
          })
          .join("\n")
    );
  }

  // --- Business info ---
  if (businessInfo.services.length > 0) {
    sections.push("SERVICES PROPOSÉS :\n" + businessInfo.services.map((s) => `- ${s}`).join("\n"));
  }
  if (businessInfo.brands.length > 0) {
    sections.push("MARQUES CONNUES (machines/pièces) :\n" + businessInfo.brands.join(", "));
  }
  if (businessInfo.interventionZones.length > 0) {
    sections.push("ZONES D'INTERVENTION :\n" + businessInfo.interventionZones.join(", "));
  }
  if (businessInfo.conditions.trim()) {
    sections.push("CONDITIONS COMMERCIALES :\n" + businessInfo.conditions.trim());
  }
  if (businessInfo.faq.length > 0) {
    sections.push(
      "QUESTIONS FRÉQUENTES :\n" +
        businessInfo.faq.map((f) => `Q: ${f.question}\nR: ${f.answer}`).join("\n\n")
    );
  }
  if (businessInfo.notes.trim()) {
    sections.push("NOTES COMMERCIALES INTERNES :\n" + businessInfo.notes.trim());
  }

  const text =
    sections.length === 0
      ? "Aucune information n'est actuellement disponible dans la base de connaissances."
      : sections.join("\n\n");

  // Union avec les correspondances de recherche (dédoublonnées par slug) :
  // un slug trouvé par la recherche mais absent de l'aperçu plafonné doit
  // quand même être accepté si l'IA le recopie dans "matchedProducts".
  const machinesBySlug = new Map(availableMachines.map((m) => [m.slug, m]));
  for (const m of searchedMachines) machinesBySlug.set(m.slug, m);
  const partsBySlug = new Map(availableParts.map((p) => [p.slug, p]));
  for (const p of searchedParts) partsBySlug.set(p.slug, p);

  return { text, machines: [...machinesBySlug.values()], parts: [...partsBySlug.values()] };
}
