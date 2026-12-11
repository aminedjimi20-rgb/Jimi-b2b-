import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getRecentAdminAlertAttempts } from "@/lib/adminAlertLog";

/** Dernières tentatives d'alerte WhatsApp admin (succès et échecs) — permet
 *  au dashboard de signaler un échec d'envoi sans que l'admin ait besoin de
 *  consulter les logs Vercel (voir lib/adminAlertLog.ts). */
export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const attempts = await getRecentAdminAlertAttempts(10);
  return NextResponse.json({ attempts });
}
