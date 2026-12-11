import type { Machine } from "@/lib/types";
import type { BuyerProfile } from "@/lib/buyers";
import type { SellerProfile } from "@/lib/sellers";
import { sendWhatsAppTextMessage } from "@/lib/whatsapp";
import { getAdminAlertPhone, buildAdminDeepLink, recordAlertOutcome } from "@/lib/adminAlerts";
import { recordAdminAlertAttempt } from "@/lib/adminAlertLog";

/** Alerte WhatsApp best-effort vers le numéro personnel de l'admin
 *  (ADMIN_ALERT_PHONE) — une alerte manquée ne doit jamais faire échouer la
 *  soumission du client. Si ADMIN_ALERT_PHONE n'est pas configuré,
 *  l'absence d'envoi est journalisée (`skipped: true`) plutôt que de
 *  disparaître silencieusement avant même d'atteindre le journal — même
 *  logique que notifyAdminIfNeeded (lib/adminAlerts.ts). Chaque tentative
 *  (succès avec wamid Meta réel, ou échec avec le détail structuré de
 *  l'erreur Meta) est journalisée via recordAlertOutcome
 *  (lib/adminAlerts.ts) — jamais seulement un console.error invisible pour
 *  l'admin. `reason` sert de repère court dans ce journal (ex. "Nouvelle
 *  annonce à valider"). */
async function sendAdminAlert(text: string, reason: string): Promise<void> {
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
  try {
    const metaMessageId = await sendWhatsAppTextMessage(adminPhone, text);
    await recordAlertOutcome({ reason, to: adminPhone, result: { ok: true, metaMessageId } });
  } catch (error) {
    await recordAlertOutcome({ reason, to: adminPhone, result: { ok: false, error } });
  }
}

/** Fires when a new machine listing is submitted for review. The admin
 *  dashboard's "Annonces à valider" tab already surfaces it in real time;
 *  this adds a WhatsApp ping for when the admin isn't looking at the
 *  dashboard. */
export async function notifyAdminNewListing(machine: Machine): Promise<void> {
  console.log(`[listings] New pending listing: ${machine.brand} ${machine.model} (${machine.id})`);
  await sendAdminAlert(
    `🆕 Nouvelle annonce à valider\n${machine.brand} ${machine.model} (${machine.tonnage} T)\n\n${buildAdminDeepLink(
      "pending",
      machine.id
    )}`,
    "Nouvelle annonce à valider"
  );
}

/** Fires when a buyer expresses interest in a published machine. */
export async function notifyAdminNewInterest(machine: Machine, leadId: string): Promise<void> {
  console.log(`[leads] New buyer interest: ${machine.brand} ${machine.model} (${machine.id})`);
  await sendAdminAlert(
    `🙋 Nouveau lead acheteur\nIntéressé par : ${machine.brand} ${machine.model}\n\n${buildAdminDeepLink(
      "machineLeads",
      leadId
    )}`,
    "Nouveau lead acheteur"
  );
}

const LEAD_TYPE_LABELS: Record<string, string> = {
  buy: "Recherche machine",
  sell: "Vente équipement",
  service: "Demande de service",
  contact: "Contact",
  offer: "J'ai ça (réponse à une recherche)",
};

/** Fires for every lead submitted via le formulaire générique du site
 *  (acheter, vendre, service, contact, ou réponse "J'ai ça" à une recherche
 *  publiée) — un seul point d'alerte pour ne rien manquer sans avoir à
 *  rouvrir l'admin en continu. */
export async function notifyAdminNewLead(type: string, data: Record<string, string>, leadId: string): Promise<void> {
  const label = LEAD_TYPE_LABELS[type] || type;
  const from = data.name || data.phone || "Client";
  const detail = data.equipmentType || data.wantedTitle || data.message || "";
  const detailLine = detail ? `\n${detail}` : "";
  await sendAdminAlert(`🆕 ${label}\nDe : ${from}${detailLine}\n\n${buildAdminDeepLink("leads", leadId)}`, label);
}

/** Fires the first time a visitor is registered as buyer or seller
 *  (findOrCreateBuyer/findOrCreateSeller créant réellement un nouveau
 *  profil, pas une correspondance existante) — jamais pour une création
 *  manuelle depuis l'admin, et jamais une seconde fois pour le même
 *  numéro de téléphone. */
export async function notifyAdminNewRegistration(
  kind: "buyer" | "seller",
  profile: BuyerProfile | SellerProfile
): Promise<void> {
  const label = kind === "buyer" ? "🙋 Nouvel acheteur inscrit" : "🏭 Nouveau vendeur inscrit";
  console.log(`[registration] New ${kind}: ${profile.name} (${profile.id})`);
  await sendAdminAlert(
    `${label}\n${profile.name}${profile.company ? ` — ${profile.company}` : ""}\n\n${buildAdminDeepLink(
      kind === "buyer" ? "buyers" : "sellers",
      profile.id
    )}`,
    label
  );
}
