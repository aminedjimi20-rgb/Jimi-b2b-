import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { sendTestAdminAlert } from "@/lib/adminAlerts";

/** Déclenche un envoi WhatsApp de test réel vers ADMIN_ALERT_PHONE et
 *  retourne le résultat complet (wamid réel en cas de succès, ou
 *  statut HTTP + code d'erreur Meta en cas d'échec) — permet de vérifier
 *  la livraison en production sans dépendre des logs Vercel ni d'un
 *  message client réel (voir lib/adminAlerts.ts). */
export async function POST() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await sendTestAdminAlert();
  return NextResponse.json(result);
}
