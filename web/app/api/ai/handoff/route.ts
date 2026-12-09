import { NextRequest, NextResponse } from "next/server";
import { createHandoffToken } from "@/lib/handoffTokens";
import { isRateLimited } from "@/lib/rateLimit";

/**
 * Crée un jeton de handoff site -> WhatsApp (voir lib/handoffTokens.ts),
 * appelé par le bouton flottant JIMI AI (components/JimiAiWidget.tsx) juste
 * avant d'ouvrir WhatsApp. Aucune information personnelle requise : seul un
 * identifiant anonyme de navigateur (visitorId) et le chemin de la page
 * courante sont envoyés.
 */
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") ?? "unknown";
  if (isRateLimited(`ai-handoff:${ip}`, 20)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { pathname?: string; visitorId?: string } | null;
  const pathname = typeof body?.pathname === "string" ? body.pathname.slice(0, 300) : undefined;
  const visitorId = typeof body?.visitorId === "string" ? body.visitorId : null;

  const { token } = await createHandoffToken({ pathname, visitorId });
  return NextResponse.json({ token });
}
