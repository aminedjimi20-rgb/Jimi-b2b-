"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { AdminAlertLogEntry } from "@/lib/adminAlertLog";

/** Bandeau discret, visible sur tout le dashboard (pas lié à un onglet) :
 *  signale si une alerte WhatsApp admin récente a échoué (numéro non
 *  autorisé côté Meta, token expiré, fenêtre de conversation fermée...) —
 *  jusqu'ici invisible sans aller lire les logs Vercel (voir
 *  lib/adminAlertLog.ts). N'affiche rien tant que tout fonctionne ou que la
 *  lecture échoue elle-même (jamais bloquant). */
export function AdminAlertStatusBanner() {
  const [recentFailures, setRecentFailures] = useState<AdminAlertLogEntry[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/alert-log")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { attempts?: AdminAlertLogEntry[] } | null) => {
        if (cancelled || !data?.attempts) return;
        setRecentFailures(data.attempts.filter((a) => !a.success));
      })
      .catch(() => {
        // Jamais bloquant : un échec de lecture du journal lui-même reste silencieux.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (dismissed || recentFailures.length === 0) return null;

  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">
              {recentFailures.length} alerte{recentFailures.length > 1 ? "s" : ""} WhatsApp admin{" "}
              {recentFailures.length > 1 ? "ont" : "a"} échoué récemment
            </p>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1 text-xs font-semibold underline underline-offset-2"
            >
              {expanded ? "Masquer le détail" : "Voir le détail"}
            </button>
            {expanded && (
              <ul className="mt-2 space-y-1.5 border-t border-amber-200 pt-2">
                {recentFailures.map((f) => (
                  <li key={f.id} className="text-xs">
                    <span className="font-semibold">{f.reason}</span> — {new Date(f.createdAt).toLocaleString("fr-FR")}
                    <br />
                    <span className="text-amber-700">{f.errorMessage}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Fermer"
          className="shrink-0 text-amber-600 hover:text-amber-900"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
