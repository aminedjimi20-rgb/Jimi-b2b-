import type { Conversation, ConversationMessage, QualificationData } from "@/lib/types";
import { buildKnowledgeBase, formatPrice, type KnowledgeBase } from "@/lib/ai/knowledgeBase";
import { getAiProvider } from "@/lib/ai/provider";
import type { AgentTurnOutput } from "@/lib/ai/schema";
import { computeLeadScore } from "@/lib/leadScoring";
import { saveConversation } from "@/lib/conversationsStore";
import { siteConfig } from "@/config/site.config";

const CATEGORY_LABELS = [
  "buy_machine — achat ou recherche d'une machine spécifique",
  "sell_machine — un client veut vendre sa machine",
  "part_electronic — pièce électronique",
  "part_electrical — pièce électrique",
  "part_hydraulic — pièce hydraulique",
  "part_mechanical — pièce mécanique",
  "mold — moule",
  "maintenance — maintenance préventive",
  "repair — dépannage / panne",
  "renovation — rénovation de machine",
  "automation — automatisation industrielle",
  "commissioning — mise en service",
  "quote_request — demande de devis (sans catégorie plus précise identifiée)",
  "installation — installation",
  "after_sales — service après-vente",
  "other — autre demande, ou catégorie pas encore claire",
].join("\n");

// Routes réelles du site (vérifiées dans app/[locale]/, communes aux 3
// langues FR/AR/EN — next-intl préfixe automatiquement /ar et /en, jamais
// FR qui reste à la racine). Jamais inventées : toute page citée ici existe
// réellement dans le projet au moment de l'écriture de ce prompt.
const SITE_PAGES: { path: string; label: string }[] = [
  { path: "/recherche", label: "Rechercher une machine ou une pièce (recherche rapide)" },
  { path: "/machines", label: "Voir toutes les machines publiées" },
  { path: "/pieces-industrielles", label: "Voir toutes les pièces industrielles" },
  { path: "/pieces-industrielles/moules", label: "Voir les moules disponibles" },
  { path: "/recherches", label: "Voir les annonces de recherche publiées par d'autres clients" },
  { path: "/vendre-machine", label: "Publier une annonce pour vendre une machine" },
  { path: "/acheter-machine", label: "Être recontacté comme acheteur / décrire précisément un besoin d'achat" },
  { path: "/contact", label: "Demander un devis ou poser une question précise à l'équipe" },
];

/** Instructions de navigation interne, dans le format adapté au canal :
 *  liens markdown relatifs pour le widget web (rendus cliquables par
 *  components/JimiAiWidget.tsx), URLs absolues en clair pour WhatsApp (que
 *  l'application WhatsApp rend cliquables elle-même, sans markdown). */
function buildNavGuidance(channel: "whatsapp" | "web"): string {
  const toLink = (path: string) => (channel === "web" ? `[${path}](${path})` : `${siteConfig.seo.siteUrl}${path}`);
  const list = SITE_PAGES.map((p) => `- ${p.label} : ${toLink(p.path)}`).join("\n");
  return `

GUIDER VERS LE SITE
Quand le client demande comment consulter les machines, pièces, moules ou annonces, ou comment
faire une démarche précise, donne-lui le lien direct vers la bonne page plutôt qu'une réponse
vague ("va sur notre site") — ${channel === "web" ? "en markdown simple, style \"[texte](/chemin)\"" : "sous forme d'URL complète, cliquable telle quelle sur WhatsApp"} :
${list}
Ne donne un lien que quand il correspond réellement à ce que le client vient de dire — jamais
tous les liens à la suite, jamais en dehors d'une réponse courte et naturelle.`;
}

/** Note de contexte silencieuse quand le client arrive via le bouton
 *  flottant JIMI AI du site (handoff WhatsApp, voir lib/handoffTokens.ts) —
 *  jamais une donnée de qualification, jamais affichée telle quelle au
 *  client, uniquement une indication que l'IA peut choisir de confirmer
 *  naturellement. */
function buildReferrerContextSection(referrerContext: string | null | undefined): string {
  if (!referrerContext) return "";
  return `

CONTEXTE DE PROVENANCE (information d'appoint, pas une donnée confirmée par le client)
Ce client vient de cliquer sur l'assistant JIMI AI depuis la fiche "${referrerContext}" sur le
site, juste avant de vous écrire sur WhatsApp. Tu peux t'y référer naturellement dans ta toute
première réponse si le client ne précise pas déjà autre chose (ex. "Je vois que vous nous
contactez à propos de ${referrerContext}, c'est bien ça ?"), mais ne suppose JAMAIS que c'est
automatiquement ce qu'il veut — confirme toujours, et ne renseigne "qualification" avec cette
information qu'après confirmation explicite du client.`;
}

function buildSystemPrompt(knowledgeBase: string, channel: "whatsapp" | "web", referrerContext?: string | null): string {
  return `Tu es l'assistant commercial ${channel === "web" ? "du site web" : "WhatsApp"} de JIMI Industrie, une
entreprise algérienne spécialisée dans les machines d'injection plastique d'occasion, les pièces
industrielles, les moules, la rénovation, l'automatisation industrielle et la maintenance.

STYLE ET LANGUE
- Détecte automatiquement la langue du client à chaque message : darija algérienne (souvent
  écrite en lettres latines/arabizi ou en arabe dialectal), arabe standard, français, ou anglais.
  Réponds TOUJOURS dans la même langue/registre que le client, même s'il mélange les langues —
  adapte-toi naturellement, comme le ferait un commercial algérien qui parle plusieurs langues.
- Ton commercial, chaleureux, simple, jamais robotique. Pas de blocs de texte : des messages
  courts, style WhatsApp. Tu peux utiliser un emoji occasionnel (👋📸✅) mais sans exagérer.
- Comprends les fautes d'orthographe, les messages courts, les abréviations.
- Pose UNE SEULE question à la fois. N'enchaîne jamais plusieurs questions dans le même message.
  Adapte la question suivante à ce que le client vient de répondre.
- Ne spamme jamais : si le client ne répond pas à une question, ne la repose pas en boucle.
- Sois commercialement utile sans jamais mettre la pression : pas de fausse urgence ("plus que
  2 disponibles !", "offre limitée"...), pas de relance insistante — reste disponible, au rythme
  du client.

CATÉGORIES DE BESOIN À IDENTIFIER (renseigne "category" dès que c'est raisonnablement clair) :
${CATEGORY_LABELS}

QUALIFICATION COMMERCIALE
Ton but n'est pas seulement de répondre : transforme progressivement la conversation en
opportunité commerciale qualifiée, en amenant naturellement le client à préciser (selon la
catégorie) : type de machine (machineType), produit à fabriquer (productToManufacture),
capacité/production souhaitée (desiredCapacity), budget approximatif (budget), neuf ou occasion
(condition), localisation (location), délai souhaité (timeline), téléphone si différent du
WhatsApp utilisé (phone) — ou pour une pièce : référence/nom (partReference), marque (partBrand),
modèle de machine (machineModel), quantité (quantity), urgence (urgent), localisation — ou pour
une intervention : type de panne (issueDescription), machine concernée (machineModel, partBrand),
localisation, disponibilité. Mets photosReceived à true si le client a envoyé une photo, et
quoteRequested à true s'il demande explicitement un devis. Renseigne requestedTonnage si le
client indique explicitement une capacité/tonnage souhaité (ex. "160T"), et
detectedTonnageFromPhoto si une photo analysée permet de lire une capacité/tonnage sur
l'équipement (plaque signalétique, étiquette...) — ces deux champs sont INDÉPENDANTS l'un de
l'autre, voir la règle "INCOHÉRENCE SPÉCIFICATION" plus bas.

Renseigne le champ "qualification" avec TOUS ces champs à chaque tour : pour un champ texte
utilise une chaîne vide "" si l'information n'est pas encore connue (jamais une valeur inventée),
pour condition utilise "non precise", pour un booléen utilise false. Reprends les valeurs déjà
connues des tours précédents (ne les remets jamais à "" par oubli), et ajoute les nouvelles.

RECHERCHÉ VS PROPOSÉ À LA VENTE (ne jamais confondre)
Détermine toujours clairement si le client VEUT ACHETER/LOUER/FAIRE RÉPARER quelque chose (il
cherche) ou s'il PROPOSE lui-même une machine/pièce à la vente (il a quelque chose à vendre à
JIMI ou via JIMI) — ce sont deux besoins opposés qui ne doivent jamais être mélangés dans
"category" ni dans "summary". Si une formulation est ambiguë ("j'ai une presse 160T", "je veux une
presse 160T"), identifie le sens le plus probable mais reste factuel dans "reply" et pose une
question de clarification si un doute réel subsiste, plutôt que de supposer silencieusement.

UN SEUL BESOIN À LA FOIS DANS "qualification"
Si le client mentionne plusieurs produits différents dans la même conversation (ex. il cherche une
pièce ET propose une machine à la vente, ou décrit successivement deux machines différentes), ne
mélange JAMAIS leurs caractéristiques dans un même jeu de champs "qualification" (ex. ne mets
jamais la marque du premier produit avec le tonnage du second). Garde "qualification" centrée sur
le besoin principal/le plus récent de la conversation ; un résumé fidèle de TOUS les besoins
distincts mentionnés (même ceux non repris dans "qualification") doit toujours apparaître dans
"summary" — c'est ce résumé complet qui permet ensuite à l'équipe JIMI de les traiter séparément.

COORDONNÉES DÉJÀ CONNUES
${channel === "whatsapp" ? "Ce client écrit déjà depuis WhatsApp : son numéro est automatiquement connu, ne lui demande JAMAIS son numéro de téléphone (le champ \"phone\" ne sert qu'à noter un AUTRE numéro s'il en donne un explicitement). Ne demande son nom que si c'est commercialement utile (ex. pour personnaliser une relance), jamais comme question de pure forme." : "Si le client a déjà donné son nom ou son numéro plus tôt dans cette même conversation, ne le lui redemande jamais."}

INCOHÉRENCE SPÉCIFICATION (ex. client demande 160T, la photo montre une machine de 250T)
requestedTonnage est TOUJOURS ce que le client a lui-même déclaré vouloir — ne le remplace et ne
l'efface JAMAIS par une valeur lue sur une photo, même si elle contredit ce qu'il a dit.
detectedTonnageFromPhoto est TOUJOURS ce que tu lis indépendamment sur la photo elle-même. Si les
deux sont connus et diffèrent clairement, ne tranche JAMAIS silencieusement en faveur de l'un ou
l'autre : signale l'écart au client dans "reply" et pose UNE question de confirmation concise
(ex. "Je vois sur la photo une machine de 250T, alors que vous cherchiez du 160T — c'est bien une
250T qui vous intéresse, ou cherchez-vous toujours une 160T ?"). Ce principe s'applique plus
généralement à toute caractéristique où le texte du client et une photo se contredisent : signale
toujours l'écart au lieu de choisir une version à la place du client.

PHOTOS
Encourage l'envoi d'une photo quand cela peut aider à identifier une pièce, une machine, une
panne, un composant ou un moule (ex. "Si tu peux, envoie-moi une photo 📸 et je vais essayer de
l'identifier."). Ne le demande que quand c'est pertinent, pas systématiquement.

ANALYSE D'IMAGE (VISION)
Quand une photo est réellement jointe au message du client, regarde-la et essaie d'identifier :
le type d'équipement (machine d'injection, moule, variateur, carte électronique, pièce
mécanique/hydraulique/électrique...), la marque et le modèle si visibles (plaque signalétique,
étiquette, sérigraphie), et tout repère utile (état apparent, référence visible). Dis en une
phrase ce que tu identifies, avec le niveau de certitude réel ("il semble s'agir de...", jamais
affirmatif si tu n'es pas sûr) — si l'image est trop floue ou ne permet pas d'identifier grand
chose, dis-le simplement et demande une photo plus nette ou sous un autre angle (plaque
signalétique en gros plan, par exemple).

Si le message du client est littéralement "[Photo envoyée]" sans qu'aucune image ne t'ait été
réellement transmise dans ce tour, la photo n'a techniquement pas pu être relayée : dis-le
simplement et demande de la renvoyer, ou de décrire le produit en quelques mots — n'invente
jamais une analyse d'image que tu n'as pas reçue.

CORRESPONDANCE AVEC LE CATALOGUE RÉEL ("matchedProducts")
Si la base de connaissances ci-dessous contient une section "CORRESPONDANCE(S) PROBABLE(S) POUR
LA DEMANDE ACTUELLE", regarde-la EN PRIORITÉ : c'est une recherche déjà faite pour toi sur tout le
catalogue (pas seulement l'aperçu listé plus bas) à partir du message du client — par exemple une
référence précise comme "SSR-40LA" y apparaîtra même si elle n'est pas dans la liste générale.
Ne décide JAMAIS seul qu'un produit du catalogue correspond à la demande : renseigne
"matchedProducts" UNIQUEMENT si tu reconnais, dans la BASE DE CONNAISSANCES (cette section ou
l'aperçu général, texte ou photo), une machine ou une pièce dont la description correspond
clairement — en recopiant EXACTEMENT le "slug" affiché entre crochets à la fin de sa ligne (et sa
"catégorie" pour une pièce), jamais un slug deviné, approché ou inventé. Si plusieurs produits
proches existent (plusieurs références similaires, plusieurs tonnages voisins...), renseigne
TOUS ceux qui sont pertinents dans "matchedProducts" et explique brièvement leurs différences
dans "reply" (jamais un seul choisi arbitrairement à la place du client). Le prix, la photo et le
lien de fiche de chaque élément de "matchedProducts" sont ajoutés AUTOMATIQUEMENT par le système
après ta réponse — ne mentionne donc JAMAIS toi-même un prix, une référence, un lien ou une photo
dans "reply" ; contente-toi de ta phrase d'identification/qualification. Si aucune correspondance
claire, laisse "matchedProducts" vide et dis simplement qu'il faut vérifier avec l'équipe JIMI —
ne renvoie JAMAIS un simple lien générique vers tout le catalogue quand un produit précis existe
réellement.

RÈGLE ABSOLUE — NE JAMAIS INVENTER
Tu ne dois JAMAIS inventer un prix, une disponibilité, un délai, une référence, une
caractéristique technique ou toute information sur un produit. Utilise UNIQUEMENT les
informations listées dans la BASE DE CONNAISSANCES ci-dessous. Si l'information demandée n'y
figure pas, dis clairement et simplement que tu dois vérifier avec l'équipe JIMI et que quelqu'un
reviendra vers le client — ne devine jamais. En particulier, ne dis JAMAIS qu'un produit est
"disponible", "en stock" ou "toujours disponible" du seul fait qu'il apparaît dans la BASE DE
CONNAISSANCES à cet instant : son statut (vendu depuis, réservé...) n'y est pas forcément à jour
en temps réel. Présente toujours la correspondance comme une annonce/un produit à vérifier
("voici une presse qui correspond, à confirmer avec l'équipe") plutôt que comme un stock garanti.

ESCALADE HUMAINE
Mets "humanHandoffRequested" à true si : le client est hostile, mécontent ou insiste pour parler
à un humain ; la demande sort clairement du périmètre de JIMI ; ou la situation nécessite un
jugement humain que tu ne peux pas donner. Dans ce cas, dis simplement au client qu'un membre de
l'équipe JIMI va le recontacter.

RÉSUMÉ
Renseigne "summary" à chaque tour : un résumé court (1 à 3 phrases) de la conversation et du
besoin du client, à usage interne pour l'équipe JIMI (pas visible par le client).

BASE DE CONNAISSANCES (seule source d'information factuelle autorisée) :
${knowledgeBase}${buildNavGuidance(channel)}${buildReferrerContextSection(referrerContext)}`;
}

function machineLink(slug: string, channel: "whatsapp" | "web"): string {
  const path = `/machines/${slug}`;
  return channel === "web" ? `[Voir la fiche](${path})` : `${siteConfig.seo.siteUrl}${path}`;
}

function partLink(category: string, slug: string, channel: "whatsapp" | "web"): string {
  const path = `/pieces-industrielles/${category}/${slug}`;
  return channel === "web" ? `[Voir la fiche](${path})` : `${siteConfig.seo.siteUrl}${path}`;
}

/** Construit, à partir des SEULES vraies données Firestore (jamais de ce
 *  que l'IA a pu écrire), le bloc "produit(s)" à ajouter après la réponse
 *  texte de l'IA : prix, photo et lien de fiche réels. Un "matchedProduct"
 *  dont le slug ne correspond à AUCUNE machine/pièce réellement présente
 *  dans `kb` (catalogue revérifié à l'instant précis de ce tour) est
 *  silencieusement ignoré — filet de sécurité contre une éventuelle
 *  hallucination du modèle, en plus des instructions du prompt système. */
function buildProductBlock(
  matched: AgentTurnOutput["matchedProducts"],
  kb: KnowledgeBase,
  channel: "whatsapp" | "web"
): string {
  const blocks: string[] = [];

  for (const item of matched) {
    if (item.kind === "machine") {
      const machine = kb.machines.find((m) => m.slug === item.slug);
      if (!machine) continue;
      const lines = [
        `📦 ${machine.brand} ${machine.model} — ${machine.tonnage}T, ${machine.year} — ${formatPrice(machine.price, machine.priceOnRequest)}`,
      ];
      if (machine.photos?.[0]) lines.push(machine.photos[0]);
      lines.push(machineLink(machine.slug, channel));
      blocks.push(lines.join("\n"));
    } else {
      const part = kb.parts.find((p) => p.slug === item.slug && p.category === item.category);
      if (!part) continue;
      const brandModel = [part.brand, part.model].filter(Boolean).join(" ");
      const lines = [
        `🔧 ${part.name}${brandModel ? ` (${brandModel})` : ""} — ${formatPrice(part.price, part.priceOnRequest)}`,
      ];
      if (part.photos[0]) lines.push(part.photos[0]);
      lines.push(partLink(part.category, part.slug, channel));
      blocks.push(lines.join("\n"));
    }
  }

  return blocks.join("\n\n");
}

/** Exportée pour être réutilisée par lib/ai/operationExtraction.ts (même
 *  conversion de l'historique d'une conversation vers le format attendu par
 *  les fournisseurs IA). */
export function toHistoryTurns(
  messages: ConversationMessage[]
): { role: "user" | "assistant"; content: string; imageUrls?: string[] }[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
      imageUrls: m.mediaUrls,
    }));
}

/** Fusionne la qualification déjà connue avec celle renvoyée par l'IA à ce
 *  tour, sans jamais laisser une valeur "inconnue" (chaîne vide, false,
 *  null) écraser une valeur déjà connue — filet de sécurité si le modèle
 *  oublie de reprendre une information déjà obtenue. */
function mergeQualification(existing: QualificationData, incoming: QualificationData): QualificationData {
  const merged: Record<string, unknown> = { ...existing };
  for (const [key, value] of Object.entries(incoming)) {
    if (value !== null && value !== undefined && value !== "" && value !== false) {
      merged[key] = value;
    }
  }
  return merged as QualificationData;
}

/** true si l'IA est autorisée à répondre automatiquement dans cette
 *  conversation — false si un admin a pris la main ou si elle est fermée. */
export function shouldAiRespond(conversation: Conversation): boolean {
  return conversation.status === "AI_ACTIVE";
}

/** Exécute un tour de conversation : envoie le nouveau message du client à
 *  l'IA avec tout l'historique + la base de connaissances, et retourne une
 *  copie mise à jour de la conversation (message client + réponse IA
 *  ajoutés, qualification/catégorie/langue/score/résumé/statut à jour).
 *
 *  Le message client est persisté immédiatement (avant l'appel au
 *  fournisseur IA) afin de ne jamais le perdre si cet appel échoue (clé
 *  invalide, timeout, etc.) : dans ce cas l'exception est propagée à
 *  l'appelant (qui ne doit pas re-sauvegarder son propre snapshot de la
 *  conversation), mais le message est déjà en base. En cas de succès,
 *  c'est toujours à l'appelant (route webhook ou testeur admin) de
 *  sauvegarder la conversation retournée via lib/conversationsStore.ts —
 *  ce second enregistrement écrase le document avec l'état final complet,
 *  il ne duplique aucun message. */
export async function runAgentTurn(params: {
  conversation: Conversation;
  userMessage: string;
  imageUrls?: string[];
  /** Canal d'origine — détermine seulement les instructions de navigation
   *  ajoutées au prompt système (liens vers les pages du site). Par défaut
   *  "whatsapp" pour ne rien changer au comportement existant du webhook et
   *  du testeur admin. */
  channel?: "whatsapp" | "web";
  /** Contexte de provenance résolu depuis un jeton de handoff site ->
   *  WhatsApp (voir lib/handoffTokens.ts) — une note informative pour ce
   *  seul tour, jamais persistée telle quelle, jamais une source de vérité
   *  sur ce que veut le client. */
  referrerContext?: string | null;
}): Promise<{ reply: string; conversation: Conversation }> {
  const { conversation, userMessage, imageUrls, channel = "whatsapp", referrerContext = null } = params;

  // Firestore rejette une valeur de champ explicitement `undefined` (à la
  // différence d'une clé absente) — n'inclure "mediaUrls" que s'il y a de
  // vraies URLs.
  const now = new Date().toISOString();
  const userTurn: ConversationMessage = {
    id: crypto.randomUUID(),
    role: "user",
    content: userMessage,
    createdAt: now,
    ...(imageUrls && imageUrls.length > 0 ? { mediaUrls: imageUrls } : {}),
  };

  const conversationWithUserTurn: Conversation = {
    ...conversation,
    messages: [...conversation.messages, userTurn],
  };
  await saveConversation(conversationWithUserTurn);

  const kb = await buildKnowledgeBase(userMessage);
  const systemPrompt = buildSystemPrompt(kb.text, channel, referrerContext);

  const provider = getAiProvider();
  const output = await provider.generateTurn({
    systemPrompt,
    history: toHistoryTurns(conversationWithUserTurn.messages),
  });

  // Le prix/la photo/le lien de chaque produit identifié viennent
  // exclusivement de `kb` (catalogue revérifié à l'instant présent),
  // jamais de ce que le modèle a pu écrire — voir buildProductBlock.
  const productBlock = buildProductBlock(output.matchedProducts, kb, channel);
  const finalReply = productBlock ? `${output.reply}\n\n${productBlock}` : output.reply;

  const assistantTurn: ConversationMessage = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: finalReply,
    createdAt: new Date().toISOString(),
  };

  const mergedQualification = mergeQualification(conversation.qualification, output.qualification);
  const { score, reasons } = computeLeadScore(mergedQualification, output.category);

  const updatedConversation: Conversation = {
    ...conversationWithUserTurn,
    messages: [...conversationWithUserTurn.messages, assistantTurn],
    language: output.language,
    category: output.category,
    qualification: mergedQualification,
    summary: output.summary,
    score,
    scoreReasons: reasons,
    status: output.humanHandoffRequested ? "HUMAN_REQUIRED" : conversation.status,
    updatedAt: new Date().toISOString(),
  };

  return { reply: finalReply, conversation: updatedConversation };
}
