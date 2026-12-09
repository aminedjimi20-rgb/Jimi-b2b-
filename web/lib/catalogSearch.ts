import type { Part } from "@/lib/types";
import type { PublicMachine } from "@/lib/data";

/** Recherche déterministe (pas un appel IA) dans le catalogue COMPLET —
 *  volontairement indépendante du plafond appliqué à l'aperçu du catalogue
 *  dans lib/ai/knowledgeBase.ts (MAX_PARTS_PER_CATEGORY, MAX_MACHINES) : une
 *  référence précise (ex. "SSR-40LA") doit rester trouvable même si elle
 *  n'apparaît pas dans les N premiers éléments listés pour la navigation
 *  générale. Sert à présenter à l'IA, en tête de prompt, les correspondances
 *  probables pour la demande du client — l'IA garde la main pour choisir
 *  lesquelles sont réellement pertinentes (voir "matchedProducts"). */

/** Exportée pour être réutilisée par la détection de doublons
 *  (lib/commercialOperationsRouting.ts) — même normalisation texte. */
export function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function queryTokens(query: string): string[] {
  return normalize(query)
    .split(" ")
    .filter((t) => t.length >= 3);
}

export function searchParts(query: string, allParts: Part[], limit = 5): Part[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];
  const normalizedQuery = normalize(query);

  return allParts
    .filter((p) => p.status === "published" || p.status === "reserved" || p.status === "sold")
    .map((part) => {
      const reference = part.reference ? normalize(part.reference) : "";
      const haystack = normalize(
        [part.reference, part.name, part.brand, part.model, part.compatibility].filter(Boolean).join(" ")
      );
      let score = 0;
      if (reference && reference === normalizedQuery) score += 100;
      else if (reference && normalizedQuery.includes(reference)) score += 60;
      else if (reference && tokens.some((t) => reference.includes(t))) score += 30;
      for (const token of tokens) {
        if (haystack.includes(token)) score += token.length >= 5 ? 3 : 1;
      }
      return { part, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.part);
}

export function searchMachines(query: string, allMachines: PublicMachine[], limit = 5): PublicMachine[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];

  return allMachines
    .filter((m) => m.status === "published")
    .map((machine) => {
      const haystack = normalize(
        [machine.brand, machine.model, machine.reference, `${machine.tonnage}t`, `${machine.tonnage} tonnes`]
          .filter(Boolean)
          .join(" ")
      );
      let score = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) score += token.length >= 5 ? 3 : 1;
      }
      return { machine, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.machine);
}
