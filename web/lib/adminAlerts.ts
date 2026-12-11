import { sendWhatsAppTextMessage } from "@/lib/whatsapp";
import { recordAdminAlertAttempt } from "@/lib/adminAlertLog";
import { siteConfig } from "@/config/site.config";
import type { Conversation, ConversationStatus, LeadScoreLevel, QualificationData } from "@/lib/types";

export function getAdminAlertPhone(): string | null {
  const phone = process.env.ADMIN_ALERT_PHONE?.trim();
  return phone || null;
}

/** Lien absolu (cliquable depuis WhatsApp) vers un onglet précis du
 *  dashboard admin, et éventuellement l'élément à y ouvrir directement. */
export function buildAdminDeepLink(tab: string, id?: string): string {
  const url = new URL("/admin/dashboard", siteConfig.seo.siteUrl);
  url.searchParams.set("tab", tab);
  if (id) url.searchParams.set("id", id);
  return url.toString();
}

const CHANNEL_LABELS: Record<Conversation["channel"], string> = {
  whatsapp: "WhatsApp",
  web: "Widget site",
  test: "Test",
};

/** Alerte WhatsApp envoyée à l'admin (numéro personnel, distinct du numéro
 *  business) quand une conversation (WhatsApp ou widget IA du site) mérite
 *  son attention alors qu'il n'est pas en train de regarder le dashboard :
 *  nouvelle conversation, demande de devis, lead qui devient HOT, ou
 *  passage en HUMAN_REQUIRED. Best-effort — une alerte manquée ne doit
 *  jamais faire échouer le traitement du message client. */
export async function notifyAdminIfNeeded(params: {
  conversation: Conversation;
  isNewConversation: boolean;
  previousStatus: ConversationStatus;
  previousScore: LeadScoreLevel;
  /** Qualification avant ce tour — permet de détecter une transition
   *  précise (ex. quoteRequested false -> true) sans alerter à nouveau à
   *  chaque tour suivant une fois la valeur déjà connue. Optionnel pour ne
   *  pas casser un appelant existant qui ne la fournirait pas encore : dans
   *  ce cas la détection "demande de devis" est simplement ignorée. */
  previousQualification?: QualificationData;
}): Promise<void> {
  const adminPhone = getAdminAlertPhone();
  if (!adminPhone) return;

  const { conversation, isNewConversation, previousStatus, previousScore, previousQualification } = params;
  const becameHumanRequired = conversation.status === "HUMAN_REQUIRED" && previousStatus !== "HUMAN_REQUIRED";
  const becameHot = conversation.score === "HOT" && previousScore !== "HOT";
  const becameQuoteRequested = Boolean(
    conversation.qualification.quoteRequested && previousQualification && !previousQualification.quoteRequested
  );

  if (!isNewConversation && !becameHumanRequired && !becameHot && !becameQuoteRequested) return;

  const reason = becameHumanRequired
    ? "⚠️ Intervention humaine requise"
    : becameQuoteRequested
      ? "📝 Demande de devis"
      : becameHot
        ? "🔥 Lead HOT"
        : "💬 Nouvelle conversation";
  const who = conversation.customerName || conversation.customerPhone || "Client";
  const lastMessage = conversation.messages[conversation.messages.length - 1]?.content ?? "";

  const text = `${reason}\n${who} (${CHANNEL_LABELS[conversation.channel]})\n"${lastMessage}"\n\n${buildAdminDeepLink(
    "conversations",
    conversation.id
  )}`;

  try {
    const metaMessageId = await sendWhatsAppTextMessage(adminPhone, text);
    await recordAdminAlertAttempt({ reason, to: adminPhone, success: true, metaMessageId });
  } catch (error) {
    console.error("Échec de l'alerte admin WhatsApp :", error);
    await recordAdminAlertAttempt({
      reason,
      to: adminPhone,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
  }
}
