"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X, Volume2 } from "lucide-react";

const STORAGE_KEY = "jimi-site-guide-seen-v1";

/** Fenêtre "Guide du site" affichée une seule fois, à la toute première
 *  visite d'un visiteur sur la page d'accueil (mémorisé via localStorage —
 *  jamais réaffichée ensuite sur ce navigateur). La vidéo passée en prop
 *  est déjà celle de la langue active (résolue côté serveur, voir
 *  app/[locale]/page.tsx) ; si aucune vidéo n'est configurée pour cette
 *  langue, ce composant ne s'affiche jamais (voir lib/homeGuideVideoStore.ts).
 *  Lecture automatique avec le son activé — les navigateurs bloquent parfois
 *  l'autoplay non muet avant toute interaction : si `play()` échoue pour
 *  cette raison, un bouton "Activer le son" reste visible en secours plutôt
 *  que de rester silencieusement figé. */
export function HomeGuideModal({ videoUrl }: { videoUrl: string | null }) {
  const t = useTranslations("siteGuide");
  const [open, setOpen] = useState(false);
  const [needsTapForSound, setNeedsTapForSound] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!videoUrl) return;
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch {
      // Stockage indisponible (navigation privée, etc.) : on affiche quand
      // même le guide une fois, tant pis si ça se répète sur ce navigateur.
    }
    // Lecture de localStorage (système externe) au montage, cas d'usage
    // classique des effets — faux positif de ce diagnostic expérimental du
    // compilateur (voir PushSettingsLink.tsx pour le même motif).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(true);
  }, [videoUrl]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const video = videoRef.current;
    video?.play().catch(() => setNeedsTapForSound(true));
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Best-effort : si l'écriture échoue, le guide pourra se réafficher
      // plus tard sur ce navigateur — jamais bloquant pour le visiteur.
    }
  }

  function tapToPlayWithSound() {
    setNeedsTapForSound(false);
    const video = videoRef.current;
    if (video) {
      video.muted = false;
      video.play().catch(() => {});
    }
  }

  if (!open || !videoUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
    >
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl bg-black shadow-2xl">
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent p-4">
          <p className="text-sm font-bold text-white drop-shadow">{t("title")}</p>
          <button
            type="button"
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-[var(--color-ink)] shadow-lg hover:bg-slate-100"
          >
            {t("skip")} <X size={16} />
          </button>
        </div>

        <video
          ref={videoRef}
          src={videoUrl}
          autoPlay
          playsInline
          controls
          onEnded={close}
          className="aspect-video w-full bg-black"
        />

        {needsTapForSound && (
          <button
            type="button"
            onClick={tapToPlayWithSound}
            className="absolute inset-x-0 bottom-4 mx-auto flex w-fit items-center gap-1.5 rounded-full bg-white/95 px-4 py-2 text-sm font-semibold text-[var(--color-ink)] shadow-lg hover:bg-white"
          >
            <Volume2 size={15} /> {t("enableSound")}
          </button>
        )}
      </div>
    </div>
  );
}
