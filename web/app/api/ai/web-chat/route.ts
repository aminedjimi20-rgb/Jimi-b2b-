import { NextRequest, NextResponse } from "next/server";
import { createWebConversation, getConversationById, saveConversation } from "@/lib/conversationsStore";
import { runAgentTurn, shouldAiRespond } from "@/lib/ai/agent";
import { notifyAdminIfNeeded } from "@/lib/adminAlerts";
import { isRateLimited } from "@/lib/rateLimit";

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
  return NextResponse.json({ conversation });
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") ?? "unknown";
  if (isRateLimited(`ai-web-chat:${ip}`, 15)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { conversationId?: string; message?: string } | null;
  const message = body?.message?.trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!message) {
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
    return NextResponse.json({ conversationId: conversation.id, conversation });
  }

  try {
    const { reply, conversation: updated } = await runAgentTurn({
      conversation,
      userMessage: message,
      channel: "web",
    });
    await saveConversation(updated);
    await notifyAdminIfNeeded({ conversation: updated, isNewConversation, previousStatus, previousScore, previousQualification });
    return NextResponse.json({ conversationId: updated.id, reply, conversation: updated });
  } catch (error) {
    // Le message du visiteur est déjà persisté par runAgentTurn avant
    // l'appel IA (voir commit 53aed4c) — seule la réponse automatique est
    // indisponible ; on le signale au widget sans faire échouer la requête.
    console.error("Erreur de traitement du widget IA (web) :", error);
    return NextResponse.json({ conversationId: conversation.id, error: "ai_unavailable" }, { status: 503 });
  }
}
