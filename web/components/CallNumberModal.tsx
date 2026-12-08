"use client";

import { useTranslations } from "next-intl";
import { Phone, X } from "lucide-react";
import { callNumbers } from "@/config/site.config";

/** Fenêtre de choix du numéro à appeler — remplace un lien "tel:" direct
 *  partout où un bouton "Appeler" existait, pour laisser le visiteur
 *  choisir parmi les 3 numéros de JIMI Industrie (centralisés dans
 *  config/site.config.ts → callNumbers) avant de composer. Chaque appelant
 *  (WhatsAppFloatingButton, PartCard, fiche pièce...) garde son propre
 *  bouton déclencheur existant — ce composant ne gère que la fenêtre
 *  elle-même, pour ne rien changer au style de chaque bouton. */
export function CallNumberModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("callModal");
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        className="animate-fade-up w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="call-modal-title" className="text-base font-bold text-[var(--color-ink)]">
              {t("title")}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("cancel")}
            className="shrink-0 rounded-md p-1 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-2)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {callNumbers.map((n) => (
            <a
              key={n.href}
              href={`tel:${n.href}`}
              className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] px-4 py-3 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-surface-2)]"
            >
              <Phone size={18} className="shrink-0 text-[var(--color-accent)]" />
              {n.label}
            </a>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-xl border border-[var(--color-border)] py-2.5 text-sm font-semibold text-[var(--color-text-muted)] hover:bg-[var(--color-surface-2)]"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
