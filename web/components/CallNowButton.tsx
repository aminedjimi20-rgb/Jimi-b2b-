"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CallNumberModal } from "@/components/CallNumberModal";

/** Bouton "Appeler" autonome (état + modale inclus) pour les pages serveur
 *  qui ne peuvent pas gérer elles-mêmes l'ouverture de CallNumberModal (pas
 *  de hooks dans un composant serveur) — ex. la fiche pièce. */
export function CallNowButton({ variant = "outline" }: { variant?: "primary" | "secondary" | "outline" | "ghost" | "whatsapp" }) {
  const t = useTranslations("cta");
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} variant={variant} icon={<Phone size={17} />}>
        {t("callNow")}
      </Button>
      <CallNumberModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
