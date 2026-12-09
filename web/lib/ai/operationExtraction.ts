import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { getAnthropicClient } from "@/lib/ai/anthropicClient";
import { toAnthropicMessages } from "@/lib/ai/anthropicProvider";
import { toHistoryTurns } from "@/lib/ai/agent";
import { normalize } from "@/lib/catalogSearch";
import type { ConversationMessage, QualificationData } from "@/lib/types";

/**
 * Analyse "Transformer en opérations commerciales" (Dashboard admin) : un
 * seul appel Claude (vision incluse) sur TOUTE la conversation, qui détecte
 * chaque intention commerciale distincte et la restitue sous une forme
 * structurée — jamais de prix/référence/photo inventés, jamais de
 * publication automatique (voir lib/commercialOperations.ts, qui ne crée
 * rien de réel tant que l'admin n'a pas validé chaque proposition).
 *
 * Pas de .describe() sur les champs de OperationFieldsSchema, même raison
 * que QualificationSchema dans lib/ai/schema.ts (limite de complexité de
 * schéma côté API) — le sens de chaque champ est expliqué dans le prompt.
 */

const OperationFieldsSchema = z.object({
  brand: z.string(),
  model: z.string(),
  partReference: z.string(),
  machineType: z.string(),
  requestedTonnage: z.string(),
  detectedTonnageFromPhoto: z.string(),
  condition: z.enum(["neuf", "occasion", "non precise"]),
  location: z.string(),
  quantity: z.string(),
  price: z.string(),
  description: z.string(),
  issueDescription: z.string(),
  title: z.string(),
  propertyKind: z.string(),
  surface: z.string(),
  activity: z.enum(["vente", "location", "non precise"]),
});

const OperationSchema = z.object({
  kind: z.enum([
    "sell_machine",
    "buy_machine",
    "sell_part",
    "buy_part",
    "service",
    "real_estate",
    "buy_real_estate",
    "other",
  ]),
  fields: OperationFieldsSchema,
  missingFields: z.array(z.string()),
});

export const OperationExtractionSchema = z.object({
  operations: z
    .array(OperationSchema)
    .describe(
      "Une entrée par intention commerciale distincte et réellement actionnable détectée dans toute la conversation. Tableau vide si rien d'actionnable (ex. simple salutation, question déjà répondue)."
    ),
});

export type ExtractedOperation = z.infer<typeof OperationSchema>;
export type OperationExtractionOutput = z.infer<typeof OperationExtractionSchema>;

const MODEL = "claude-sonnet-5";
const MAX_TOKENS = 4096;

/** Termes distinctifs d'une opération (marque/modèle/référence/type de
 *  bien/titre) — jamais `description`, trop générique pour servir de
 *  signal fiable de proximité avec une photo. */
function distinctiveTerms(fields: ExtractedOperation["fields"]): string[] {
  return [fields.brand, fields.model, fields.partReference, fields.propertyKind, fields.machineType, fields.title]
    .map((value) => normalize(value))
    .filter((value) => value.length >= 3);
}

const PHOTO_ASSOCIATION_MAX_RADIUS = 10;

/** Distance (en nombre de messages) jusqu'au message précédent le plus
 *  proche qui mentionne un des termes — jamais en avant : sur WhatsApp, une
 *  photo suit quasi toujours la description du produit ("j'ai une presse
 *  Haitian, voici la photo"), jamais l'inverse dans les conversations
 *  réelles observées. `Infinity` si aucun message précédent ne correspond
 *  dans le rayon de recherche. */
function nearestPrecedingMatch(messages: ConversationMessage[], fromIndex: number, terms: string[]): number {
  if (terms.length === 0) return Infinity;
  for (let distance = 1; distance <= PHOTO_ASSOCIATION_MAX_RADIUS; distance++) {
    const index = fromIndex - distance;
    if (index < 0) break;
    if (terms.some((term) => normalize(messages[index].content).includes(term))) return distance;
  }
  return Infinity;
}

/**
 * Associe chaque photo reçue dans la conversation à l'opération (ou aux
 * opérations, en cas d'égalité) la plus pertinente, au lieu de proposer le
 * même pool complet de photos à toutes les opérations détectées (bug
 * confirmé lors de l'audit : une conversation avec plusieurs intentions
 * voyait toutes ses photos candidates pour chaque opération, sans
 * distinction).
 *
 * Heuristique déterministe (pas un second appel IA) : pour chaque message
 * contenant une photo, on cherche pour chaque opération la distance au
 * message précédent le plus proche qui mentionne un de ses termes
 * distinctifs (marque, modèle, référence, type de bien, titre), puis on
 * attribue la photo à l'opération (ou aux opérations ex æquo) dont la
 * distance est la plus courte. Si aucune opération n'a de correspondance,
 * la photo reste proposée comme candidate pour TOUTES les opérations
 * plutôt que d'être perdue — l'admin choisit explicitement via
 * `selectedPhotos` dans la carte de validation.
 */
export function assignPhotosToOperations(
  messages: ConversationMessage[],
  items: ExtractedOperation[]
): string[][] {
  const termsPerItem = items.map((item) => distinctiveTerms(item.fields));
  const result: string[][] = items.map(() => []);
  if (items.length === 0) return result;

  messages.forEach((message, index) => {
    const mediaUrls = message.mediaUrls;
    if (!mediaUrls || mediaUrls.length === 0) return;

    const distances = termsPerItem.map((terms) => nearestPrecedingMatch(messages, index, terms));
    const minDistance = Math.min(...distances);

    if (!Number.isFinite(minDistance)) {
      // Aucune opération ne se distingue : jamais de photo perdue.
      result.forEach((bucket) => bucket.push(...mediaUrls));
      return;
    }
    distances.forEach((distance, itemIndex) => {
      if (distance === minDistance) result[itemIndex].push(...mediaUrls);
    });
  });

  return result.map((urls) => Array.from(new Set(urls)));
}

function buildExtractionPrompt(params: { summary: string | null; qualification: QualificationData }): string {
  const { summary, qualification } = params;
  const knownQualification = Object.entries(qualification)
    .filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false && v !== "non precise")
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  return `Tu analyses une conversation commerciale complète (WhatsApp) entre un client et JIMI Industrie
(machines d'injection plastique d'occasion, pièces industrielles, moules, rénovation,
automatisation, maintenance) pour la transformer en fiches commerciales exploitables par l'équipe.

TÂCHE
Lis TOUS les messages de la conversation (pas seulement le dernier) ainsi que les photos jointes,
et identifie CHAQUE intention commerciale distincte et réellement actionnable. Une même
conversation peut contenir PLUSIEURS intentions indépendantes (ex. le client vend une machine, ET
cherche une pièce, ET veut acheter une autre machine) : crée une entrée séparée par intention,
SANS jamais mélanger les informations de deux intentions différentes dans la même entrée.

TYPES D'OPÉRATION ("kind")
- sell_machine : le client propose SA machine (il la possède) à la vente OU à la location — les
  deux utilisent ce même kind, précise laquelle via le champ "activity" (jamais un kind séparé
  pour la location de machine).
- buy_machine : le client cherche une machine, à ACHETER ou à LOUER (il ne la possède pas) —
  même logique, "activity" précise laquelle.
- sell_part : le client propose UNE PIÈCE à la vente ou à la location (rare mais possible, ex.
  outillage) — "activity" précise laquelle.
- buy_part : le client cherche une pièce/référence qu'il veut acheter, louer ou faire
  réparer/remplacer.
- service : demande de maintenance, dépannage, installation, mise en service — sur une machine
  que le client possède déjà (pas un achat/vente).
- real_estate : le client POSSÈDE un terrain, une usine, un hangar/entrepôt, un local
  industriel/commercial ou un atelier, et veut le VENDRE ou le LOUER (le proposer en location) —
  jamais une machine ni une pièce, même si elle se trouve dans ce bien : un terrain avec une
  machine dedans donne DEUX opérations séparées (real_estate pour le terrain, sell_machine pour la
  machine), jamais mélangées dans la même entrée.
- buy_real_estate : le client CHERCHE à acheter ou à louer un terrain, une usine, un hangar, un
  local industriel/commercial ou un atelier (il ne le possède pas) — symétrique de real_estate,
  jamais mélangé avec lui : relis le sens exact de la phrase (il cherche vs il propose).
- other : toute autre demande commerciale qui ne rentre dans aucune catégorie ci-dessus.
Ne confonds JAMAIS une machine que le client VEUT ACHETER avec une machine qu'il PROPOSE À LA
VENTE — relis le sens exact de la phrase, ne suppose jamais. Ne confonds JAMAIS non plus un bien
immobilier (terrain, usine, hangar, local, atelier) avec une machine ou une pièce : un bien se
décrit par une superficie/localisation/activité (vente ou location), jamais par une marque, un
modèle ou une référence.

CHAMPS ("fields") — renseigne une chaîne vide "" pour tout ce qui n'est pas confirmé, jamais une
valeur inventée ou plausible :
- brand, model : marque/modèle si identifiés (texte ou photo).
- partReference : référence de pièce si mentionnée ou lisible sur une photo.
- machineType : type de machine/équipement en texte libre si pas de marque/modèle précis.
- requestedTonnage : capacité/tonnage EXPLICITEMENT demandé ou déclaré par le client en toutes
  lettres — jamais déduit d'une photo.
- detectedTonnageFromPhoto : capacité/tonnage lu INDÉPENDAMMENT sur une photo (plaque
  signalétique, étiquette) — jamais recopié depuis requestedTonnage. Si les deux sont connus et
  diffèrent, renseigne-les TOUS LES DEUX tels quels (ne tranche jamais toi-même) : l'admin verra
  l'écart et confirmera avec le client.
- condition : "neuf", "occasion" ou "non precise".
- location : wilaya/ville si mentionnée.
- quantity : quantité si pertinent (pièces).
- price : prix si communiqué par le client, en texte tel quel (ex. "2 500 000 DA", "à négocier").
- description : résumé factuel court (1-3 phrases) de cette intention précise, sans extrapoler.
- issueDescription : pour "service" uniquement — description de la panne/besoin.
- title : titre court (5-8 mots) utile pour une annonce "Recherché" (buy_machine/buy_part/
  buy_real_estate).
- propertyKind : pour "real_estate"/"buy_real_estate" uniquement — un seul mot parmi "terrain",
  "usine", "hangar", "local", "atelier" ou "autre", selon la description du client (jamais déduit
  d'une marque/modèle).
- surface : pour "real_estate"/"buy_real_estate" uniquement — superficie telle que déclarée (ex.
  "800 m²"), jamais estimée si non donnée.
- activity : pour tous les kinds concernant une machine, une pièce ou un bien immobilier
  (sell_machine, buy_machine, sell_part, buy_part, real_estate, buy_real_estate) — "vente" si le
  client veut vendre/acheter, "location" s'il veut louer/proposer en location, "non precise" si
  l'intention vente/location n'est pas clairement exprimée (ne jamais deviner laquelle ; la
  grande majorité des machines/pièces sont à la vente, mais ne suppose jamais "vente" sans
  indice — laisse "non precise" si le client n'a pas précisé).

missingFields : liste les clés de "fields" ci-dessus que tu n'as PAS pu déterminer avec confiance
pour cette intention (ex. ["brand", "price"]) — sert à les signaler à l'admin, jamais à les
deviner.

NE JAMAIS INVENTER
Aucun prix, aucune référence, aucune caractéristique technique non explicitement dite ou visible
sur une photo. En cas de doute, laisse le champ vide et ajoute-le à missingFields plutôt que de
supposer.

${knownQualification ? `INFORMATIONS DÉJÀ EXTRAITES PENDANT LA CONVERSATION (à réutiliser si pertinent, ne pas contredire sans raison) :\n${knownQualification}\n` : ""}${summary ? `RÉSUMÉ INTERNE DÉJÀ DISPONIBLE :\n${summary}\n` : ""}
Réponds uniquement avec la structure demandée ("operations" : tableau, vide si rien
d'actionnable).`;
}

type HistoryTurn = ReturnType<typeof toHistoryTurns>[number];

/**
 * L'API Anthropic exige une alternance STRICTE user/assistant, un premier
 * tour "user", ET un DERNIER tour "user" (ce modèle ne supporte pas le
 * pré-remplissage d'un tour assistant — erreur 400 "This model does not
 * support assistant message prefill. The conversation must end with a user
 * message."). La conversation live (lib/ai/agent.ts) ne rencontre jamais ces
 * cas : chaque message entrant reçoit immédiatement une réponse IA tant que
 * shouldAiRespond() est vrai, et l'appel part toujours du message client
 * qui vient d'être ajouté. Mais l'historique BRUT d'une conversation admin
 * peut légitimement violer les deux règles :
 * - alternance : dès qu'une conversation bascule en
 *   HUMAN_REQUIRED/HUMAN_ACTIVE (handoff humain), le webhook continue
 *   d'enregistrer chaque nouveau message client ("user") sans jamais
 *   ajouter de réponse IA entre eux — plusieurs tours "user" consécutifs.
 * - dernier tour : si la dernière action de la conversation est une réponse
 *   (IA ou admin, tour "assistant") et que le client n'a pas encore
 *   répondu, l'historique se termine par "assistant" — c'était la cause
 *   réelle de l'échec "This model does not support assistant message
 *   prefill" observé en production sur "Transformer en opérations
 *   commerciales".
 * On fusionne ici les tours consécutifs de même rôle, puis on ajoute un
 * dernier tour "user" neutre si l'historique se termine par "assistant" —
 * jamais en supprimant le dernier message assistant (il reste une
 * information utile pour l'analyse), jamais en perdant de texte ni de
 * photo.
 */
const ANALYSIS_TRIGGER_TURN: HistoryTurn = {
  role: "user",
  content:
    "Analyse à présent l'intégralité de la conversation ci-dessus et renvoie la structure demandée (voir les instructions système).",
};

function sanitizeForAlternation(history: HistoryTurn[]): HistoryTurn[] {
  const merged: HistoryTurn[] = [];
  for (const turn of history) {
    const last = merged[merged.length - 1];
    if (last && last.role === turn.role) {
      last.content = turn.content ? `${last.content}\n${turn.content}` : last.content;
      if (turn.imageUrls && turn.imageUrls.length > 0) {
        last.imageUrls = [...(last.imageUrls ?? []), ...turn.imageUrls];
      }
    } else {
      merged.push({ ...turn, imageUrls: turn.imageUrls ? [...turn.imageUrls] : undefined });
    }
  }
  // Ne devrait jamais se produire (une conversation démarre toujours par un
  // message client, voir newConversation) mais l'API rejetterait sinon tout
  // l'appel : on le garantit explicitement plutôt que de laisser échouer.
  while (merged.length > 0 && merged[0].role !== "user") merged.shift();

  // Voir le commentaire ci-dessus : l'API refuse un appel se terminant par
  // "assistant". On ajoute un tour "user" neutre plutôt que de tronquer le
  // dernier message assistant.
  if (merged.length > 0 && merged[merged.length - 1].role === "assistant") {
    merged.push({ ...ANALYSIS_TRIGGER_TURN });
  }

  return merged;
}

/** Lance l'extraction sur toute la conversation (historique + images) —
 *  un seul appel Claude, jamais par tour comme la conversation live. */
export async function extractOperations(params: {
  messages: ConversationMessage[];
  summary: string | null;
  qualification: QualificationData;
}): Promise<ExtractedOperation[]> {
  const history = sanitizeForAlternation(toHistoryTurns(params.messages));
  if (history.length === 0) {
    throw new Error("Cette conversation ne contient aucun message à analyser.");
  }

  const client = getAnthropicClient();
  const systemPrompt = buildExtractionPrompt({ summary: params.summary, qualification: params.qualification });

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    thinking: { type: "adaptive" },
    output_config: { effort: "low", format: zodOutputFormat(OperationExtractionSchema) },
    system: [{ type: "text", text: systemPrompt }],
    messages: toAnthropicMessages(history),
  });

  if (!response.parsed_output) {
    throw new Error("L'analyse de la conversation n'a pas pu être traitée (parsed_output vide).");
  }
  return response.parsed_output.operations;
}
