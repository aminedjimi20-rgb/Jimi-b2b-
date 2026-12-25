"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Volume2 } from "lucide-react";

/** Vidéo "Guide du site" jouée directement, sans bouton ni fenêtre à
 *  ouvrir — affichée juste sous les statistiques de la section Hero,
 *  toujours visible, lecture automatique dès le chargement de la page.
 *  Rien ne s'affiche si la langue active du visiteur n'a pas de vidéo
 *  configurée (voir lib/homeGuideVideoStore.ts, HomeGuideVideoSettings.tsx). */
export function HomeGuideVideo({ videoUrl }: { videoUrl: string | null }) {
  const t = useTranslations("siteGuide");
  const [needsTapForSound, setNeedsTapForSound] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!videoUrl) return;
    const video = videoRef.current;
    video?.play().catch(() => setNeedsTapForSound(true));
  }, [videoUrl]);

  function tapToPlayWithSound() {
    setNeedsTapForSound(false);
    const video = videoRef.current;
    if (video) {
      video.muted = false;
      video.play().catch(() => {});
    }
  }

  if (!videoUrl) return null;

  return (
    <div className="animate-fade-up mx-auto mt-10 w-full max-w-xl" style={{ animationDelay: "320ms" }}>
      <p className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-300">{t("title")}</p>
      <div className="relative overflow-hidden rounded-2xl bg-black shadow-2xl">
        <video
          ref={videoRef}
          src={videoUrl}
          autoPlay
          loop
          playsInline
          controls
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
