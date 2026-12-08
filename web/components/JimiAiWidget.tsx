"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import { buildWhatsAppLink, siteConfig } from "@/config/site.config";
import mascotImage from "@/public/mascot/jimi-robot.png";

const VISITOR_ID_KEY = "jimi-visitor-id";

/** Identifiant technique anonyme de navigateur — jamais une identité
 *  personnelle, jamais demandé ni affiché au visiteur. Sert uniquement à
 *  accompagner la création d'un jeton de handoff (voir lib/handoffTokens.ts)
 *  à titre indicatif côté serveur (jamais utilisé pour retrouver ou
 *  dédupliquer une conversation : c'est le numéro WhatsApp qui joue ce
 *  rôle une fois la conversation démarrée). */
function getOrCreateVisitorId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return null;
  }
}

/** Bouton flottant JIMI AI : ouvre directement une conversation WhatsApp
 *  avec l'assistant IA (numéro Cloud API dédié, distinct du numéro
 *  professionnel du bouton WhatsApp vert), message pré-rempli — le client
 *  reste toujours libre de le modifier et doit explicitement appuyer sur
 *  Envoyer dans WhatsApp. Un jeton de handoff à usage unique (15 min) est
 *  inclus pour transmettre, sans aucune donnée personnelle, le contexte de
 *  la page consultée (ex. fiche machine) à la conversation WhatsApp qui
 *  démarre ; si sa création échoue, WhatsApp s'ouvre quand même, avec un
 *  message pré-rempli sans référence — jamais bloquant pour le visiteur. */
export function JimiAiWidget() {
  const t = useTranslations("aiWidget");
  const tWhatsapp = useTranslations("whatsappMessages");
  const [opening, setOpening] = useState(false);

  async function openWhatsAppAssistant() {
    if (opening) return;
    setOpening(true);
    // Ouvert de façon synchrone, dans le même geste de clic, pour éviter
    // qu'un navigateur bloque la fenêtre après l'attente réseau ci-dessous.
    const win = typeof window !== "undefined" ? window.open("", "_blank") : null;
    const greeting = tWhatsapp("aiAssistant");

    try {
      const res = await fetch("/api/ai/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pathname: typeof window !== "undefined" ? window.location.pathname : undefined,
          visitorId: getOrCreateVisitorId(),
        }),
      });
      const json = res.ok ? ((await res.json()) as { token?: string }) : null;
      const message = json?.token ? `${greeting}\n\n[ref:${json.token}]` : greeting;
      const link = buildWhatsAppLink(message, siteConfig.contact.whatsappNumberAi);
      if (win) win.location.href = link;
      else window.open(link, "_blank", "noopener,noreferrer");
    } catch {
      // Le jeton est un confort, pas une condition pour contacter
      // l'assistant : en cas d'échec réseau, WhatsApp s'ouvre quand même.
      const link = buildWhatsAppLink(greeting, siteConfig.contact.whatsappNumberAi);
      if (win) win.location.href = link;
      else window.open(link, "_blank", "noopener,noreferrer");
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="fixed bottom-5 start-5 z-40">
      <button
        type="button"
        onClick={openWhatsAppAssistant}
        disabled={opening}
        aria-label={t("openLabel")}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-lg shadow-black/20 ring-1 ring-black/5 transition-transform hover:scale-105 active:scale-95 disabled:opacity-70 md:h-16 md:w-16"
      >
        {opening ? (
          <Loader2 size={24} className="animate-spin text-[var(--color-accent)]" />
        ) : (
          <Image
            src={mascotImage}
            alt={t("openLabel")}
            fill
            sizes="(min-width: 768px) 64px, 56px"
            className="rounded-full object-contain p-1.5"
            priority
          />
        )}
        {!opening && <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-[var(--color-accent)]/40" />}
      </button>
    </div>
  );
}
