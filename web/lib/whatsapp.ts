/**
 * Intégration WhatsApp Business Platform (Cloud API — Meta officiel).
 * Volontairement inerte tant que les variables d'environnement ne sont pas
 * configurées : `isWhatsAppConfigured()` doit être vérifié avant tout appel,
 * et `sendWhatsAppTextMessage` lève une erreur explicite sinon. Rien ici ne
 * simule WhatsApp — c'est la vraie API Meta, prête à être activée en
 * renseignant les variables ci-dessous (voir web/.env.example).
 */

const GRAPH_API_VERSION = "v21.0";

function getConfig() {
  return {
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || "",
    appSecret: process.env.WHATSAPP_APP_SECRET || "",
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || "",
  };
}

/** true si les identifiants nécessaires pour ENVOYER des messages sont présents. */
export function isWhatsAppConfigured(): boolean {
  const { phoneNumberId, accessToken } = getConfig();
  return Boolean(phoneNumberId && accessToken);
}

/** true si les identifiants nécessaires pour RECEVOIR (webhook) sont présents. */
export function isWhatsAppWebhookConfigured(): boolean {
  const { appSecret, verifyToken } = getConfig();
  return Boolean(appSecret && verifyToken) && isWhatsAppConfigured();
}

export function getWhatsAppVerifyToken(): string {
  return getConfig().verifyToken;
}

export function getWhatsAppAppSecret(): string {
  return getConfig().appSecret;
}

/** Réponse Graph API sur un envoi réussi : `messages[0].id` est le wamid
 *  Meta — la seule preuve qu'un message a réellement été accepté (jamais un
 *  simple code 200, qui peut accompagner un corps inattendu). */
interface WhatsAppSendResponse {
  messages?: { id?: string }[];
}

interface WhatsAppErrorResponse {
  error?: { message?: string; code?: number; error_subcode?: number; type?: string };
}

/** Explications courtes des codes d'erreur Graph API les plus pertinents
 *  pour un échec d'ENVOI (pas exhaustif) — affichées à côté du message brut
 *  de Meta dans le dashboard admin, jamais à la place : le texte exact de
 *  Meta reste la source de vérité. */
const KNOWN_META_ERROR_HINTS: Record<number, string> = {
  131030:
    "Numéro destinataire non autorisé — pour un numéro de test Meta Cloud API, le destinataire doit être ajouté explicitement dans Meta for Developers → WhatsApp → Configuration de l'API → destinataires de test.",
  131047:
    "Fenêtre de conversation de 24h fermée : Meta n'autorise un message texte libre que si ce numéro a écrit à l'IA (sur ce même numéro Cloud API) dans les 24 dernières heures. Au-delà, un message modèle (template) pré-approuvé est obligatoire.",
  131026: "Message non livrable — le numéro destinataire n'est probablement pas un compte WhatsApp actif.",
  190: "Jeton d'accès invalide ou expiré (WHATSAPP_ACCESS_TOKEN) — les jetons de test Meta expirent généralement sous 24h sauf jeton système longue durée.",
  100: "Paramètre invalide dans la requête envoyée à Meta.",
};

export function describeMetaErrorCode(code: number | undefined): string | null {
  if (code === undefined) return null;
  return KNOWN_META_ERROR_HINTS[code] ?? null;
}

/** Erreur structurée (pas un message texte à parser) — code HTTP de la
 *  réponse Graph API, et si Meta a renvoyé un corps JSON d'erreur
 *  exploitable, son code et son message exacts. Permet aux appelants
 *  (lib/adminAlerts.ts, lib/notifications.ts) de journaliser le détail réel
 *  plutôt qu'une chaîne aplatie. */
export class WhatsAppSendError extends Error {
  readonly httpStatus: number;
  readonly metaErrorCode?: number;
  readonly metaErrorMessage?: string;
  readonly rawBody: string;

  constructor(httpStatus: number, rawBody: string, context?: string) {
    let metaErrorCode: number | undefined;
    let metaErrorMessage: string | undefined;
    try {
      const parsed = rawBody ? (JSON.parse(rawBody) as WhatsAppErrorResponse) : null;
      metaErrorCode = parsed?.error?.code;
      metaErrorMessage = parsed?.error?.message;
    } catch {
      // Corps non-JSON : on garde rawBody tel quel, pas de code/message structurés.
    }
    const hint = describeMetaErrorCode(metaErrorCode);
    super(
      `${context ? `${context} ` : ""}Échec de l'envoi WhatsApp (${httpStatus})${
        metaErrorCode ? ` [code Meta ${metaErrorCode}]` : ""
      } : ${metaErrorMessage ?? rawBody}${hint ? `\n→ ${hint}` : ""}`
    );
    this.name = "WhatsAppSendError";
    this.httpStatus = httpStatus;
    this.metaErrorCode = metaErrorCode;
    this.metaErrorMessage = metaErrorMessage;
    this.rawBody = rawBody;
  }
}

/** Envoie un message texte via la Cloud API et renvoie le wamid Meta du
 *  message envoyé — jamais une simple confirmation "ça a marché" déduite du
 *  seul code HTTP 200 : si Meta répond 200 sans id de message exploitable
 *  (forme de réponse inattendue), c'est traité comme un échec explicite,
 *  pas un succès supposé. À utiliser uniquement dans le webhook (réponse de
 *  l'IA, alertes admin) — jamais côté client. */
export async function sendWhatsAppTextMessage(to: string, body: string): Promise<string> {
  const { phoneNumberId, accessToken } = getConfig();
  if (!phoneNumberId || !accessToken) {
    throw new Error(
      "WhatsApp Cloud API non configurée (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN manquants)."
    );
  }

  const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    }),
  });

  const rawBody = await res.text().catch(() => "");

  if (!res.ok) {
    throw new WhatsAppSendError(res.status, rawBody);
  }

  let parsed: WhatsAppSendResponse | null = null;
  try {
    parsed = rawBody ? (JSON.parse(rawBody) as WhatsAppSendResponse) : null;
  } catch {
    // Corps non-JSON malgré un 200 : traité ci-dessous comme un échec, pas
    // une exception de parsing qui masquerait la vraie cause.
  }
  const messageId = parsed?.messages?.[0]?.id;
  if (!messageId) {
    throw new WhatsAppSendError(
      res.status,
      rawBody || "(corps vide)",
      "Réponse WhatsApp 200 sans id de message exploitable —"
    );
  }
  return messageId;
}

// Les images WhatsApp sont déjà plafonnées à 5 Mo par Meta côté envoi — cette
// limite est une seconde protection côté serveur, pas une valeur à ajuster
// pour autoriser des fichiers plus gros.
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

/** Télécharge un média reçu sur WhatsApp (ex. `message.image.id` du
 *  webhook) via le Graph API : l'URL de livraison de Meta exige le même
 *  jeton d'accès et expire rapidement, donc jamais exploitable telle
 *  quelle par un tiers (comme l'API Anthropic pour la vision) — d'où ce
 *  téléchargement en deux temps (métadonnées puis fichier). */
export async function downloadWhatsAppMedia(mediaId: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const { accessToken } = getConfig();
  if (!accessToken) {
    throw new Error("WhatsApp Cloud API non configurée (WHATSAPP_ACCESS_TOKEN manquant).");
  }

  const metaRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!metaRes.ok) {
    throw new Error(`Échec de récupération des métadonnées média WhatsApp (${metaRes.status}).`);
  }
  const meta = (await metaRes.json()) as { url?: string; mime_type?: string; file_size?: number };
  if (!meta.url) {
    throw new Error("URL média WhatsApp introuvable dans la réponse Graph API.");
  }
  if (typeof meta.file_size === "number" && meta.file_size > MAX_MEDIA_BYTES) {
    throw new Error(`Média WhatsApp trop volumineux (${meta.file_size} octets).`);
  }

  const fileRes = await fetch(meta.url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!fileRes.ok) {
    throw new Error(`Échec du téléchargement du média WhatsApp (${fileRes.status}).`);
  }
  const arrayBuffer = await fileRes.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_MEDIA_BYTES) {
    throw new Error(`Média WhatsApp trop volumineux (${arrayBuffer.byteLength} octets).`);
  }
  return { buffer: Buffer.from(arrayBuffer), mimeType: meta.mime_type || "image/jpeg" };
}
