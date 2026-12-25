"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X, Volume2, PlayCircle } from "lucide-react";

/** Bouton permanent "Guide du site" (jamais une fenêtre surprise à la
 *  première visite — l'admin a explicitement demandé un repère fixe plutôt
 *  qu'un popup) : affiché juste sous les statistiques de la section Hero,
 *  toujours visible, ouvre à la demande la vidéo de la langue active du
 *  visiteur. Rien ne s'affiche si cette langue n'a pas de vidéo configurée
 *  (voir lib/homeGuideVideoStore.ts, HomeGuideVideoSettings.tsx). */
export function HomeGuideButton({ videoUrl }: { videoUrl: string | null }) {
  const t = useTranslations("siteGuide");
  const [open, setOpen] = useState(false);
  const [needsTapForSound, setNeedsTapForSound] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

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
    setNeedsTapForSound(false);
  }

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
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="animate-fade-up mx-auto mt-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
        style={{ animationDelay: "320ms" }}
      >
        <PlayCircle size={17} className="text-[var(--color-accent-2)]" />
        {t("title")}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label={t("title")}
        >
          <div
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl bg-black shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent p-4">
              <p className="text-sm font-bold text-white drop-shadow">{t("title")}</p>
              <button
                type="button"
                onClick={close}
                className="rounded-full bg-white/90 p-2 text-[var(--color-ink)] shadow-lg hover:bg-white"
                aria-label={t("close")}
              >
                <X size={16} />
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
      )}
    </>
  );
}
