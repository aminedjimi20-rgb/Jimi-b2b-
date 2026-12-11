import { sendWhatsAppTextMessage, WhatsAppSendError } from "@/lib/whatsapp";
import { recordAdminAlertAttempt, type AdminAlertLogEntry } from "@/lib/adminAlertLog";
import { siteConfig } from "@/config/site.config";
import type { Conversation, ConversationStatus, LeadScoreLevel, QualificationData } from "@/lib/types";

export function getAdminAlertPhone(): string | null {
  const phone = process.env.ADMIN_ALERT_PHONE?.trim();
  return phone || null;
}

/** Jamais le numéro complet hors d'un appel authentifié admin : ne garde
 *  que l'indicatif pays (3 premiers chiffres) et les 2 derniers, le reste
 *  masqué — assez pour qu'un admin confirme "c'est le bon numéro" sans
 *  exposer la valeur complète dans une réponse API. */
export function maskPhone(phone: string): string {
  if (phone.length <= 6) return "***";
  return `${phone.slice(0, 3)}${"*".repeat(phone.length - 5)}${phone.slice(-2)}`;
}

export function getAdminAlertConfigStatus(): { configured: boolean; maskedPhone: string | null } {
  const phone = getAdminAlertPhone();
  return { configured: Boolean(phone), maskedPhone: phone ? maskPhone(phone) : null };
}

/** Journalise le résultat d'un envoi (succès avec wamid réel, ou échec avec
 *  le détail structuré Meta quand disponible — jamais une chaîne aplatie
 *  seule) — partagé par toutes les alertes (lib/adminAlerts.ts,
 *  lib/notifications.ts) et par l'envoi de test manuel. */
export async function recordAlertOutcome(params: {
  reason: string;
  to: string;
  result: { ok: true; metaMessageId: string } | { ok: false; error: unknown };
}): Promise<Omit<AdminAlertLogEntry, "id" | "createdAt">> {
  const { reason, to, result } = params;
  if (result.ok) {
    const entry = { reason, to, success: true as const, metaMessageId: result.metaMessageId };
    await recordAdminAlertAttempt(entry);
    return entry;
  }
  console.error("Échec de l'alerte admin WhatsApp :", result.error);
  const { error } = result;
  const entry =
    error instanceof WhatsAppSendError
      ? {
          reason,
          to,
          success: false as const,
          errorMessage: error.message,
          httpStatus: error.httpStatus,
          metaErrorCode: error.metaErrorCode,
        }
      : {
          reason,
          to,
          success: false as const,
          errorMessage: error instanceof Error ? error.message : String(error),
        };
  await recordAdminAlertAttempt(entry);
  return entry;
}

/** Envoi de test manuel déclenché depuis le dashboard admin (bouton
 *  "Tester l'envoi") — jamais un envoi silencieux : le résultat complet
 *  (wamid réel ou erreur Meta structurée) est retourné ET journalisé, pour
 *  diagnostiquer en production sans dépendre des logs Vercel. */
export async function sendTestAdminAlert(): Promise<
  { configured: false } | (Omit<AdminAlertLogEntry, "id" | "createdAt"> & { configured: true })
> {
  const adminPhone = getAdminAlertPhone();
  if (!adminPhone) return { configured: false };

  const reason = "🧪 Test manuel";
  const text = `${reason}\nSi tu reçois ce message, les alertes admin fonctionnent.\n\n${new Date().toLocaleString(
    "fr-FR"
  )}`;

  try {
    const metaMessageId = await sendWhatsAppTextMessage(adminPhone, text);
    const entry = await recordAlertOutcome({ reason, to: adminPhone, result: { ok: true, metaMessageId } });
    return { ...entry, configured: true };
  } catch (error) {
    const entry = await recordAlertOutcome({ reason, to: adminPhone, result: { ok: false, error } });
    return { ...entry, configured: true };
  }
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
  const { conversation, isNewConversation, previousStatus, previousScore, previousQualification } = params;
  const becameHumanRequired = conversation.status === "HUMAN_REQUIRED" && previousStatus !== "HUMAN_REQUIRED";
  const becameHot = conversation.score === "HOT" && previousScore !== "HOT";
  const becameQuoteRequested = Boolean(
    conversation.qualification.quoteRequested && previousQualification && !previousQualification.quoteRequested
  );
  const shouldAlert = isNewConversation || becameHumanRequired || becameHot || becameQuoteRequested;
  if (!shouldAlert) return;

  const reason = becameHumanRequired
    ? "⚠️ Intervention humaine requise"
    : becameQuoteRequested
      ? "📝 Demande de devis"
      : becameHot
        ? "🔥 Lead HOT"
        : "💬 Nouvelle conversation";

  // Calculé APRÈS shouldAlert (pas avant, comme précédemment) : un
  // événement qui AURAIT dû alerter mais ne peut pas (ADMIN_ALERT_PHONE
  // absent) est désormais journalisé comme tel (`skipped: true`), au lieu
  // de disparaître silencieusement avant même d'atteindre le journal —
  // seul moyen de répondre à "sendAdminAlert est-il réellement appelé
  // pour ces conversations ?" depuis le dashboard plutôt que par
  // hypothèse.
  const adminPhone = getAdminAlertPhone();
  if (!adminPhone) {
    await recordAdminAlertAttempt({
      reason,
      to: "",
      success: false,
      skipped: true,
      errorMessage: "ADMIN_ALERT_PHONE non configuré — alerte non tentée.",
    });
    return;
  }

  const who = conversation.customerName || conversation.customerPhone || "Client";
  const lastMessage = conversation.messages[conversation.messages.length - 1]?.content ?? "";

  const text = `${reason}\n${who} (${CHANNEL_LABELS[conversation.channel]})\n"${lastMessage}"\n\n${buildAdminDeepLink(
    "conversations",
    conversation.id
  )}`;

  try {
    const metaMessageId = await sendWhatsAppTextMessage(adminPhone, text);
    await recordAlertOutcome({ reason, to: adminPhone, result: { ok: true, metaMessageId } });
  } catch (error) {
    await recordAlertOutcome({ reason, to: adminPhone, result: { ok: false, error } });
  }
}
