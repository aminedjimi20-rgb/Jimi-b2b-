import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import {
  isWhatsAppWebhookConfigured,
  getWhatsAppVerifyToken,
  getWhatsAppAppSecret,
  sendWhatsAppTextMessage,
  downloadWhatsAppMedia,
} from "@/lib/whatsapp";
import { uploadBufferToCloudinary } from "@/lib/cloudinaryServerUpload";
import { getOrCreateConversationByPhone, appendMessage, saveConversation } from "@/lib/conversationsStore";
import { runAgentTurn, shouldAiRespond } from "@/lib/ai/agent";
import { notifyAdminIfNeeded } from "@/lib/adminAlerts";
import { HANDOFF_REF_PATTERN, consumeHandoffToken } from "@/lib/handoffTokens";
import { wasAlreadyProcessed, markProcessed } from "@/lib/webhookDedup";
import { updateAdminAlertDeliveryStatus } from "@/lib/adminAlertLog";

/**
 * Webhook WhatsApp Business Platform (Meta Cloud API).
 *
 * La réponse automatique par IA est restaurée ici, mais uniquement pour le
 * numéro connecté à la Cloud API aujourd'hui (le numéro de test Meta) — le
 * numéro professionnel public reste en usage manuel dans l'app WhatsApp
 * Business classique, hors de ce code. Volontairement INERTE tant que
 * WHATSAPP_APP_SECRET / WHATSAPP_VERIFY_TOKEN / WHATSAPP_PHONE_NUMBER_ID /
 * WHATSAPP_ACCESS_TOKEN ne sont pas configurés (voir web/.env.example) : GET
 * renvoie 503 à la vérification Meta, POST renvoie 503 sans traiter le
 * message.
 */

// L'appel à Claude (avec réflexion adaptative) peut dépasser la limite par
// défaut (10s) des fonctions serverless Vercel — on l'étend explicitement.
export const maxDuration = 60;

// ---- GET : handshake de vérification Meta -----------------------------

export async function GET(request: NextRequest) {
  if (!isWhatsAppWebhookConfigured()) {
    return NextResponse.json({ error: "whatsapp_not_configured" }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === getWhatsAppVerifyToken() && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "verification_failed" }, { status: 403 });
}

// ---- POST : réception des messages -------------------------------------

interface WhatsAppWebhookPayload {
  entry?: {
    changes?: {
      value?: {
        contacts?: { profile?: { name?: string }; wa_id?: string }[];
        messages?: {
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          image?: { id?: string; caption?: string };
        }[];
        /** Accusés de livraison ASYNCHRONES Meta pour un message précédemment
         *  envoyé (par wamid) — "sent"/"delivered"/"read" en succession
         *  normale, ou "failed" avec `errors[]` si Meta a fini par rejeter la
         *  livraison après avoir pourtant accepté l'envoi (ex. code 131047).
         *  Totalement distinct de `messages` ci-dessus (messages ENTRANTS) :
         *  un même webhook ne porte jamais les deux à la fois. */
        statuses?: {
          id?: string;
          status?: "sent" | "delivered" | "read" | "failed";
          errors?: { code?: number; title?: string; message?: string }[];
        }[];
      };
    }[];
  }[];
}

function verifySignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf-8").digest("hex");
  const provided = signatureHeader.slice("sha256=".length);
  const expectedBuf = Buffer.from(expected, "hex");
  const providedBuf = Buffer.from(provided, "hex");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export async function POST(request: NextRequest) {
  if (!isWhatsAppWebhookConfigured()) {
    return NextResponse.json({ error: "whatsapp_not_configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  if (!verifySignature(rawBody, signature, getWhatsAppAppSecret())) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as WhatsAppWebhookPayload;

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const contactName = value?.contacts?.[0]?.profile?.name ?? null;

      // Accusés de livraison asynchrones (voir le commentaire sur `statuses`
      // ci-dessus) : jamais un message entrant, donc traités avant la boucle
      // `messages` et sans aucun impact sur le flux IA client. Ne concerne
      // que les wamid déjà journalisés dans adminAlertLog (alertes admin) —
      // un wamid inconnu (ex. réponse IA envoyée à un client, non
      // journalisée) ne fait simplement rien.
      for (const status of value?.statuses ?? []) {
        if (!status.id || !status.status) continue;
        await updateAdminAlertDeliveryStatus(
          status.id,
          status.status,
          status.status === "failed" ? status.errors?.[0] : undefined
        );
      }

      for (const message of value?.messages ?? []) {
        const from = message.from;
        if (!from) continue;

        // Meta peut renvoyer le même webhook (timeout réseau, absence
        // d'accusé 200 à temps...) — l'id de message WhatsApp (wamid) est
        // stable d'un envoi à l'autre, contrairement au contenu, donc un
        // identifiant fiable pour ignorer un doublon avant tout traitement
        // (message dupliqué, réponse IA dupliquée, alerte admin dupliquée).
        if (message.id && (await wasAlreadyProcessed(message.id))) continue;

        const isPhoto = message.type === "image";
        let text = message.text?.body ?? "";
        let imageUrls: string[] | undefined;

        if (isPhoto) {
          // Relaie la photo vers Cloudinary pour obtenir une URL publique
          // exploitable par la vision Claude (l'URL de livraison Meta exige
          // un jeton et expire — jamais directement utilisable par un
          // tiers). Un échec (média introuvable, Cloudinary indisponible,
          // fichier trop gros...) ne bloque jamais la conversation : on
          // retombe sur un texte générique, et le prompt système explique
          // à l'IA comment réagir dans ce cas (lib/ai/agent.ts).
          if (message.image?.id) {
            try {
              const { buffer, mimeType } = await downloadWhatsAppMedia(message.image.id);
              imageUrls = [await uploadBufferToCloudinary(buffer, mimeType, "chat/whatsapp")];
            } catch (error) {
              console.error("Échec du relais d'une image WhatsApp vers Cloudinary :", error);
            }
          }
          text = message.image?.caption?.trim() || "[Photo envoyée]";
        }

        // Handoff site -> WhatsApp (bouton flottant JIMI AI, voir
        // lib/handoffTokens.ts) : le message pré-rempli porte une référence
        // "[ref:xxxxxxxxxx]" sur sa propre ligne, jamais montrée à l'IA ni
        // au client — un jeton absent, expiré ou déjà consommé retombe
        // simplement sur une conversation WhatsApp normale, sans contexte.
        let referrerContext: string | null = null;
        const refMatch = text.match(HANDOFF_REF_PATTERN);
        if (refMatch) {
          text = text.replace(HANDOFF_REF_PATTERN, "").trim();
          const context = await consumeHandoffToken(refMatch[1]);
          if (context) referrerContext = context.label;
          if (!text) text = "Bonjour 👋";
        }
        if (!text) continue;

        try {
          const conversation = await getOrCreateConversationByPhone(from, contactName);
          const isNewConversation = conversation.messages.length === 0;
          const previousStatus = conversation.status;
          const previousScore = conversation.score;
          const previousQualification = conversation.qualification;

          if (!shouldAiRespond(conversation)) {
            // Un admin a la main ou la conversation est fermée : on
            // enregistre le message entrant sans faire répondre l'IA.
            const updated = await appendMessage(conversation.id, {
              role: "user",
              content: text,
              ...(imageUrls && imageUrls.length > 0 ? { mediaUrls: imageUrls } : {}),
            });
            if (updated) {
              await notifyAdminIfNeeded({
                conversation: updated,
                isNewConversation,
                previousStatus,
                previousScore,
                previousQualification,
              });
            }
            if (message.id) await markProcessed(message.id);
            continue;
          }

          const { reply, conversation: updated } = await runAgentTurn({
            conversation,
            userMessage: text,
            imageUrls,
            referrerContext,
          });
          await saveConversation(updated);
          await sendWhatsAppTextMessage(from, reply);
          if (message.id) await markProcessed(message.id);
          await notifyAdminIfNeeded({
            conversation: updated,
            isNewConversation,
            previousStatus,
            previousScore,
            previousQualification,
          });
        } catch (error) {
          // On ne fait jamais échouer la requête webhook (Meta désactive un
          // webhook qui échoue trop souvent) : on journalise et on continue.
          console.error("Erreur de traitement d'un message WhatsApp entrant :", error);
        }
      }
    }
  }

  return NextResponse.json({ ok: true });
}
