import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getRecentAdminAlertAttempts } from "@/lib/adminAlertLog";
import { getAdminAlertConfigStatus } from "@/lib/adminAlerts";

/** Dernières tentatives d'alerte WhatsApp admin (succès et échecs) + état de
 *  la configuration (ADMIN_ALERT_PHONE défini ou non, numéro masqué) —
 *  permet au dashboard de diagnostiquer un échec d'envoi sans que l'admin
 *  ait besoin de consulter les logs Vercel ou les variables d'environnement
 *  (voir lib/adminAlertLog.ts, lib/adminAlerts.ts). */
export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const attempts = await getRecentAdminAlertAttempts(10);
  const config = getAdminAlertConfigStatus();
  return NextResponse.json({ attempts, config });
}
