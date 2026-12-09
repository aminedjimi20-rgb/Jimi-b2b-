"use client";

import { useEffect } from "react";

/** Scrolle jusqu'à la ligne ciblée par un lien profond admin
 *  (?tab=...&id=...), ouvert depuis une alerte WhatsApp (voir
 *  lib/adminAlerts.ts / lib/notifications.ts) — une fois la liste chargée.
 *  `domId` est l'id DOM complet (ex. "lead-abc123"), déjà préfixé par
 *  l'appelant ; `dependency` doit changer quand la liste se peuple (sa
 *  longueur, typiquement) pour que l'effet retente une fois les données
 *  arrivées. */
export function useDeepLinkHighlight(domId: string | null, dependency: unknown): void {
  useEffect(() => {
    if (!domId) return;
    document.getElementById(domId)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [domId, dependency]);
}
