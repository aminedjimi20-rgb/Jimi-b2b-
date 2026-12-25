"use client";

import { useState } from "react";
import type { HomeGuideVideos } from "@/lib/homeGuideVideoStore";
import { VideoUploader } from "@/components/forms/MediaUploader";
import { Compass, Check } from "lucide-react";

const LOCALE_LABELS: Record<keyof HomeGuideVideos, string> = {
  ar: "Arabe",
  fr: "Français",
  en: "Anglais",
};

export function HomeGuideVideoSettings({ initialVideos }: { initialVideos: HomeGuideVideos }) {
  const [videos, setVideos] = useState(initialVideos);
  const [saving, setSaving] = useState(false);

  function setVideo(locale: keyof HomeGuideVideos, url: string | null) {
    setVideos((prev) => ({ ...prev, [locale]: url }));
  }

  async function save() {
    setSaving(true);
    try {
      await fetch("/api/admin/home-guide-video", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(videos),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-white p-6">
      <div className="mb-4 flex items-center gap-2">
        <Compass size={18} className="text-[var(--color-accent)]" />
        <h2 className="text-base font-bold text-[var(--color-ink)]">Guide du site (fenêtre à la première visite)</h2>
      </div>
      <p className="mb-5 text-sm text-[var(--color-text-muted)]">
        Une vidéo par langue, envoyée directement depuis la galerie de votre téléphone. Elle
        s&apos;affiche automatiquement (son activé) dans une fenêtre à la première visite d&apos;un
        visiteur sur la page d&apos;accueil, avec un bouton &laquo; Passer &raquo; toujours visible — la
        vidéo montrée dépend de la langue active du visiteur. Si une langue n&apos;a pas de vidéo, la
        fenêtre ne s&apos;affiche simplement pas pour les visiteurs de cette langue. Supprimez le
        fichier puis enregistrez pour la retirer.
      </p>
      <div className="flex flex-col gap-5">
        {(Object.keys(LOCALE_LABELS) as (keyof HomeGuideVideos)[]).map((locale) => (
          <div key={locale} className="rounded-lg border border-[var(--color-border)] p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-accent)]">
              {LOCALE_LABELS[locale]}
            </p>
            <VideoUploader value={videos[locale]} onChange={(url) => setVideo(locale, url)} />
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="mt-5 inline-flex w-fit items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0b58ad] disabled:opacity-50"
      >
        <Check size={15} />
        {saving ? "Enregistrement..." : "Enregistrer"}
      </button>
    </div>
  );
}
