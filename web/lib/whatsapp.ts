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

/** Envoie un message texte via la Cloud API. À utiliser uniquement dans le
 *  webhook (réponse de l'IA) — jamais côté client. */
export async function sendWhatsAppTextMessage(to: string, body: string): Promise<void> {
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

  if (!res.ok) {
    const errorBody = await res.text().catch(() => "");
    throw new Error(`Échec de l'envoi WhatsApp (${res.status}) : ${errorBody}`);
  }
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
