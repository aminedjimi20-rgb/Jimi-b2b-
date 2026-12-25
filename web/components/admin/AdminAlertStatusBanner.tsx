"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Send } from "lucide-react";
import type { AdminAlertLogEntry } from "@/lib/adminAlertLog";

interface AlertLogResponse {
  attempts?: AdminAlertLogEntry[];
  config?: { configured: boolean; maskedPhone: string | null };
}

type TestResult =
  | { configured: false }
  | (Omit<AdminAlertLogEntry, "id" | "createdAt"> & { configured: true });

/** Bandeau de diagnostic des alertes WhatsApp admin, visible sur tout le
 *  dashboard (pas lié à un onglet) : état de la configuration
 *  (ADMIN_ALERT_PHONE défini ou non, numéro masqué — jamais la valeur
 *  complète), historique des tentatives récentes (succès et échecs, pas
 *  seulement les échecs), et un bouton d'envoi de test réel pour obtenir
 *  une preuve concrète (wamid Meta ou erreur Meta structurée) sans attendre
 *  qu'un vrai client écrive. Avant ce composant, un échec d'envoi restait
 *  invisible sans aller lire les logs Vercel (voir lib/adminAlertLog.ts,
 *  lib/adminAlerts.ts). */
export function AdminAlertStatusBanner() {
  const [attempts, setAttempts] = useState<AdminAlertLogEntry[]>([]);
  const [config, setConfig] = useState<{ configured: boolean; maskedPhone: string | null } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  function loadLog() {
    fetch("/api/admin/alert-log")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AlertLogResponse | null) => {
        if (!data) return;
        if (data.attempts) setAttempts(data.attempts);
        if (data.config) setConfig(data.config);
      })
      .catch(() => {
        // Jamais bloquant : un échec de lecture du journal lui-même reste silencieux.
      });
  }

  useEffect(() => {
    loadLog();
  }, []);

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/alert-log/test", { method: "POST" });
      const data = (await res.json()) as TestResult;
      setTestResult(data);
      loadLog();
    } catch {
      setTestResult(null);
    } finally {
      setTesting(false);
    }
  }

  const recentFailures = attempts.filter((a) => !a.success || a.deliveryStatus === "failed");

  return (
    <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {recentFailures.length > 0 ? (
            <AlertTriangle size={16} className="shrink-0 text-amber-600" />
          ) : (
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
          )}
          <span className="font-semibold">
            Alertes WhatsApp admin :{" "}
            {config === null
              ? "..."
              : config.configured
                ? `activées (${config.maskedPhone})`
                : "ADMIN_ALERT_PHONE non configuré"}
          </span>
          {recentFailures.length > 0 && (
            <span className="text-amber-700">
              — {recentFailures.length} échec{recentFailures.length > 1 ? "s" : ""} récent
              {recentFailures.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-semibold underline underline-offset-2"
          >
            {expanded ? "Masquer l'historique" : "Voir l'historique"}
          </button>
          <button
            type="button"
            onClick={runTest}
            disabled={testing}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Tester l&apos;envoi maintenant
          </button>
        </div>
      </div>

      {testResult && (
        <div
          className={`mt-2 rounded-md border p-2 text-xs ${
            testResult.configured === false
              ? "border-amber-300 bg-amber-50 text-amber-800"
              : testResult.success
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-red-300 bg-red-50 text-red-800"
          }`}
        >
          {testResult.configured === false ? (
            "ADMIN_ALERT_PHONE n'est pas configuré — aucun envoi n'a été tenté."
          ) : testResult.success ? (
            <>Envoi réussi — wamid Meta réel : {testResult.metaMessageId}</>
          ) : (
            <>
              Échec confirmé côté Meta
              {testResult.httpStatus ? ` (HTTP ${testResult.httpStatus}` : ""}
              {testResult.metaErrorCode ? `, code ${testResult.metaErrorCode}` : ""}
              {testResult.httpStatus ? ")" : ""} :<br />
              <span className="whitespace-pre-line">{testResult.errorMessage}</span>
            </>
          )}
        </div>
      )}

      {expanded && (
        <ul className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
          {attempts.length === 0 && <li className="text-xs text-slate-500">Aucune tentative enregistrée.</li>}
          {attempts.map((a) => (
            <li key={a.id} className="text-xs">
              <span className="font-semibold">{a.reason}</span> — {new Date(a.createdAt).toLocaleString("fr-FR")} —{" "}
              {a.skipped ? (
                <span className="text-amber-700">non tentée (config absente)</span>
              ) : a.success ? (
                <span className="text-emerald-700">acceptée par Meta (wamid {a.metaMessageId})</span>
              ) : (
                <span className="text-red-700">
                  échec{a.httpStatus ? ` HTTP ${a.httpStatus}` : ""}
                  {a.metaErrorCode ? ` code ${a.metaErrorCode}` : ""}
                </span>
              )}
              {!a.success && a.errorMessage && (
                <>
                  <br />
                  <span className="whitespace-pre-line text-slate-600">{a.errorMessage}</span>
                </>
              )}
              {a.success && (
                <>
                  <br />
                  {a.deliveryStatus === "failed" ? (
                    <span className="font-semibold text-red-700">
                      ⚠ Échec de livraison confirmé par Meta (asynchrone)
                      {a.deliveryErrorCode ? ` — code ${a.deliveryErrorCode}` : ""}
                      {a.deliveryErrorMessage ? ` : ${a.deliveryErrorMessage}` : ""}
                    </span>
                  ) : a.deliveryStatus === "read" ? (
                    <span className="text-emerald-700">✓✓ lue sur le téléphone</span>
                  ) : a.deliveryStatus === "delivered" ? (
                    <span className="text-emerald-700">✓✓ livrée sur le téléphone</span>
                  ) : a.deliveryStatus === "sent" ? (
                    <span className="text-slate-500">✓ envoyée au réseau WhatsApp — livraison non confirmée</span>
                  ) : (
                    <span className="text-amber-700">
                      en attente de confirmation de livraison par Meta…
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
