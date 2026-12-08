import { NextRequest, NextResponse } from "next/server";
import { createWebConversation, getConversationById, saveConversation } from "@/lib/conversationsStore";
import { runAgentTurn, shouldAiRespond } from "@/lib/ai/agent";
import { notifyAdminIfNeeded } from "@/lib/adminAlerts";
import { isRateLimited } from "@/lib/rateLimit";
import type { Conversation } from "@/lib/types";

/** Ce que le navigateur du visiteur reçoit — jamais l'objet Conversation
 *  complet : "qualification", "summary", "score" et "category" sont des
 *  données de pipeline commercial à usage interne JIMI uniquement (voir
 *  lib/ai/agent.ts), jamais destinées au client. */
export interface PublicConversationView {
  id: string;
  status: Conversation["status"];
  messages: Conversation["messages"];
}

export function toPublicConversation(conversation: Conversation): PublicConversationView {
  return {
    id: conversation.id,
    status: conversation.status,
    messages: conversation.messages.filter((m) => m.role === "user" || m.role === "assistant"),
  };
}

/**
 * API publique du widget JIMI AI (bulle flottante du site, canal "web").
 *
 * Même moteur que l'assistant WhatsApp (lib/ai/agent.ts : runAgentTurn),
 * uniquement une variante du prompt système (liens de navigation du site
 * au lieu d'un numéro WhatsApp) — le fonctionnement WhatsApp n'est pas
 * modifié par ce fichier. Aucun message n'est envoyé via Cloud API ici : la
 * réponse part directement dans la réponse HTTP.
 */

export const maxDuration = 60;

const MAX_MESSAGE_LENGTH = 2000;
const MAX_IMAGES = 3;

/** N'accepte que des URLs de livraison Cloudinary (res.cloudinary.com) :
 *  ces URLs proviennent exclusivement de lib/cloudinaryUpload.ts (upload
 *  direct navigateur -> notre propre compte Cloudinary juste avant l'envoi
 *  du message), jamais saisies librement par le client. Ça empêche un
 *  visiteur malveillant de faire analyser par la vision Claude (à nos
 *  frais) une URL d'image arbitraire sur un autre domaine. */
function isOwnCloudinaryUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

/** Permet au widget de reprendre une conversation existante après un
 *  rechargement de page (id conservé côté client en localStorage) et de
 *  détecter un passage en HUMAN_REQUIRED/HUMAN_ACTIVE/CLOSED. L'id de
 *  conversation (UUID non deviné) joue le rôle de jeton d'accès — comme
 *  pour le testeur admin, aucune autre information que cette conversation
 *  "web" précise n'est jamais exposée. */
export async function GET(request: NextRequest) {
  const conversationId = request.nextUrl.searchParams.get("conversationId");
  if (!conversationId) {
    return NextResponse.json({ error: "missing_conversation_id" }, { status: 400 });
  }
  const conversation = await getConversationById(conversationId);
  if (!conversation || conversation.channel !== "web") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({ conversation: toPublicConversation(conversation) });
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") ?? "unknown";
  if (isRateLimited(`ai-web-chat:${ip}`, 15)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as {
    conversationId?: string;
    message?: string;
    imageUrls?: unknown;
  } | null;
  const message = body?.message?.trim().slice(0, MAX_MESSAGE_LENGTH) ?? "";
  const imageUrls = Array.isArray(body?.imageUrls)
    ? body.imageUrls.filter(isOwnCloudinaryUrl).slice(0, MAX_IMAGES)
    : undefined;

  if (!message && (!imageUrls || imageUrls.length === 0)) {
    return NextResponse.json({ error: "missing_message" }, { status: 400 });
  }

  const existing = body?.conversationId ? await getConversationById(body.conversationId) : null;
  const conversation = existing && existing.channel === "web" ? existing : await createWebConversation();

  const isNewConversation = conversation.messages.length === 0;
  const previousStatus = conversation.status;
  const previousScore = conversation.score;
  const previousQualification = conversation.qualification;

  if (!shouldAiRespond(conversation)) {
    // Un admin a pris la main ou la conversation est fermée : le widget
    // l'affiche normalement (CLOSED/HUMAN_ACTIVE), pas d'appel IA.
    return NextResponse.json({ conversationId: conversation.id, conversation: toPublicConversation(conversation) });
  }

  try {
    const { reply, conversation: updated } = await runAgentTurn({
      conversation,
      // Une image sans légende a besoin d'un texte non vide (l'API
      // Anthropic rejette un bloc texte vide) — même sentinelle que le
      // relais WhatsApp (app/api/whatsapp/webhook/route.ts).
      userMessage: message || "[Photo envoyée]",
      imageUrls,
      channel: "web",
    });
    await saveConversation(updated);
    await notifyAdminIfNeeded({ conversation: updated, isNewConversation, previousStatus, previousScore, previousQualification });
    return NextResponse.json({ conversationId: updated.id, reply, conversation: toPublicConversation(updated) });
  } catch (error) {
    // Le message du visiteur est déjà persisté par runAgentTurn avant
    // l'appel IA (voir commit 53aed4c) — seule la réponse automatique est
    // indisponible ; on le signale au widget sans faire échouer la requête.
    console.error("Erreur de traitement du widget IA (web) :", error);
    return NextResponse.json({ conversationId: conversation.id, error: "ai_unavailable" }, { status: 503 });
  }
}
