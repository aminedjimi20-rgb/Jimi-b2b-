"use client";

import { useEffect, useState, FormEvent } from "react";
import type { Transaction, TransactionKind, TransactionCategory } from "@/lib/transactions";
import type { FinancialSummary, MonthlyPoint, MonthComparison, PeriodPreset, StockValueSummary } from "@/lib/financialStats";
import { Wallet, TrendingUp, Plus, RefreshCw, X, ArrowUp, ArrowDown, Package } from "lucide-react";

/**
 * Dashboard financier — DEUX indicateurs totalement séparés (voir
 * lib/transactions.ts) :
 * - "Valeur des transactions" : machines/pièces/biens immobiliers vendus ou
 *   loués via la plateforme, uniquement des ventes RÉELLEMENT confirmées.
 * - "Chiffre d'affaires JIMI" : l'argent que JIMI Industrie gagne elle-même
 *   (prestations, rénovation, maintenance, interventions, commissions).
 * Ne jamais les additionner ni les afficher comme un seul total : chaque
 * section de cet écran les garde visuellement et numériquement distincts.
 */

const CATEGORY_LABELS: Record<TransactionCategory, string> = {
  machine: "Machine vendue",
  part: "Pièce vendue",
  real_estate_sale: "Bien immobilier vendu",
  real_estate_rental: "Location immobilière",
  service: "Prestation de service",
  renovation: "Rénovation",
  maintenance: "Maintenance",
  intervention: "Intervention",
  commission: "Commission",
  other_revenue: "Autre revenu",
};

const SALE_CATEGORY_OPTIONS: TransactionCategory[] = ["machine", "part", "real_estate_sale", "real_estate_rental"];
const REVENUE_CATEGORY_OPTIONS: TransactionCategory[] = [
  "service",
  "renovation",
  "maintenance",
  "intervention",
  "commission",
  "other_revenue",
];

const PRESET_LABELS: Record<PeriodPreset, string> = {
  today: "Aujourd'hui",
  week: "Cette semaine",
  month: "Ce mois",
  last_month: "Mois précédent",
  year: "Cette année",
  last_year: "Année précédente",
  custom: "Personnalisé",
};

const PRESETS: PeriodPreset[] = ["today", "week", "month", "last_month", "year", "last_year", "custom"];

function formatDA(n: number): string {
  return `${Math.round(n).toLocaleString("fr-FR")} DA`;
}

function formatMonth(monthIso: string): string {
  const [year, month] = monthIso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function DeltaBadge({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-xs text-[var(--color-text-muted)]">—</span>;
  const positive = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold ${
        positive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
      }`}
    >
      {positive ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

type RelatedCollection = "machines" | "parts" | "realEstate";

export function FinanceTab({
  initialRelatedCollection = null,
  initialRelatedId = null,
  initialReference = null,
}: {
  /** Pré-remplit et ouvre le formulaire depuis un lien "Enregistrer la
   *  vente" (voir SellersTab.tsx) — relie la transaction au bon
   *  enregistrement dès la saisie, pour que le garde-fou anti-doublon côté
   *  serveur (voir lib/transactions.ts) ait quelque chose à vérifier. */
  initialRelatedCollection?: RelatedCollection | null;
  initialRelatedId?: string | null;
  initialReference?: string | null;
}) {
  const [preset, setPreset] = useState<PeriodPreset>("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [monthly, setMonthly] = useState<MonthlyPoint[]>([]);
  const [comparison, setComparison] = useState<MonthComparison | null>(null);
  const [stockValue, setStockValue] = useState<StockValueSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(Boolean(initialRelatedId));
  const [submitting, setSubmitting] = useState(false);
  const [formKind, setFormKind] = useState<TransactionKind>("sale");
  const [relatedCollection, setRelatedCollection] = useState<RelatedCollection | "">(initialRelatedCollection ?? "");
  const [relatedId, setRelatedId] = useState(initialRelatedId ?? "");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ preset });
      if (preset === "custom") {
        if (customStart) params.set("start", customStart);
        if (customEnd) params.set("end", customEnd);
      }
      const res = await fetch(`/api/admin/transactions?${params.toString()}`);
      const json = await res.json();
      if (res.ok) {
        setTransactions(json.transactions ?? []);
        setSummary(json.summary ?? null);
        setMonthly(json.monthly ?? []);
        setComparison(json.comparison ?? null);
        setStockValue(json.stockValue ?? null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, customStart, customEnd]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const payload = {
      kind: formKind,
      category: String(form.get("category") ?? ""),
      amount: Number(form.get("amount")),
      date: String(form.get("date") ?? ""),
      reference: String(form.get("reference") ?? ""),
      notes: String(form.get("notes") ?? ""),
      relatedCollection: relatedCollection || null,
      relatedId: relatedId.trim() || null,
    };
    try {
      const res = await fetch("/api/admin/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setShowForm(false);
        setRelatedCollection("");
        setRelatedId("");
        await refresh();
      } else {
        const json = await res.json();
        setError(
          json.error === "missing_reference"
            ? "La référence est obligatoire."
            : json.error === "duplicate_transaction"
              ? "Une vente a déjà été enregistrée pour cet enregistrement — pas de double comptage possible."
              : "Saisie invalide — vérifiez les champs."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  const categoryOptions = formKind === "sale" ? SALE_CATEGORY_OPTIONS : REVENUE_CATEGORY_OPTIONS;

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-[var(--color-border)] bg-white p-5">
        <div className="mb-1 flex items-center gap-2">
          <Wallet size={18} className="text-[var(--color-accent)]" />
          <h2 className="text-base font-bold text-[var(--color-ink)]">Statistiques financières</h2>
        </div>
        <p className="text-sm text-[var(--color-text-muted)]">
          Deux indicateurs totalement séparés : la <strong>valeur des transactions</strong> (ce qui a été
          vendu/loué via la plateforme pour des tiers) et le <strong>chiffre d&apos;affaires JIMI</strong>{" "}
          (ce que JIMI Industrie gagne elle-même). Jamais le prix d&apos;une annonce publiée seule — uniquement
          des ventes réellement confirmées.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => setPreset(p)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                preset === p
                  ? "bg-[var(--color-ink)] text-white"
                  : "bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-slate-200"
              }`}
            >
              {PRESET_LABELS[p]}
            </button>
          ))}
          {preset === "custom" && (
            <div className="ms-2 flex items-center gap-1.5">
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="admin-input w-auto" />
              <span className="text-xs text-[var(--color-text-muted)]">→</span>
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="admin-input w-auto" />
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)]"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Actualiser
          </button>
          <button
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0b58ad]"
          >
            <Plus size={14} /> Enregistrer une transaction
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5 sm:grid-cols-3">
          <div className="flex items-center justify-between sm:col-span-3">
            <p className="text-sm font-bold text-[var(--color-ink)]">Nouvelle transaction confirmée</p>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Fermer">
              <X size={16} />
            </button>
          </div>
          <select
            value={formKind}
            onChange={(e) => setFormKind(e.target.value as TransactionKind)}
            className="admin-input"
          >
            <option value="sale">Valeur des transactions (vente/location pour un tiers)</option>
            <option value="revenue">Chiffre d&apos;affaires JIMI (revenu propre)</option>
          </select>
          <select
            name="category"
            defaultValue={
              initialRelatedCollection === "machines"
                ? "machine"
                : initialRelatedCollection === "parts"
                  ? "part"
                  : categoryOptions[0]
            }
            className="admin-input"
            key={formKind}
          >
            {categoryOptions.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <input name="amount" type="number" min="1" step="1" required placeholder="Montant (DA)" className="admin-input" />
          <input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="admin-input" />
          <input
            name="reference"
            required
            defaultValue={initialReference ?? ""}
            placeholder="Référence (ex: Haitian MA1200 — mach-412)"
            className="admin-input sm:col-span-2"
          />
          <div className="flex items-center gap-2 sm:col-span-3">
            <select
              value={relatedCollection}
              onChange={(e) => setRelatedCollection(e.target.value as RelatedCollection | "")}
              className="admin-input w-auto"
            >
              <option value="">Non liée à un enregistrement précis</option>
              <option value="machines">Liée à une machine</option>
              <option value="parts">Liée à une pièce</option>
              <option value="realEstate">Liée à un bien immobilier</option>
            </select>
            {relatedCollection && (
              <input
                value={relatedId}
                onChange={(e) => setRelatedId(e.target.value)}
                placeholder="ID de l'enregistrement"
                className="admin-input flex-1"
              />
            )}
          </div>
          {relatedCollection && relatedId && (
            <p className="text-xs text-[var(--color-text-muted)] sm:col-span-3">
              Lier la transaction empêche d&apos;enregistrer deux fois la vente du même enregistrement.
            </p>
          )}
          <textarea name="notes" placeholder="Notes (optionnel)" rows={2} className="admin-input sm:col-span-3" />
          {error && <p className="text-xs text-red-600 sm:col-span-3">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--color-ink)] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1b262f] disabled:opacity-50 sm:col-span-3"
          >
            {submitting ? "Enregistrement..." : "Enregistrer la transaction"}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-sky-700">Valeur des transactions (période)</p>
          <p className="mt-1 text-2xl font-bold text-sky-900">{formatDA(summary?.transactionValueTotal ?? 0)}</p>
          <p className="mt-1 text-xs text-sky-700">{summary?.transactionCount ?? 0} transaction(s) sur la période</p>
          {comparison && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-sky-700">
              vs mois précédent : <DeltaBadge pct={comparison.deltaPct.transactionValue} />
            </div>
          )}
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Chiffre d&apos;affaires JIMI (période)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">{formatDA(summary?.jimiRevenueTotal ?? 0)}</p>
          <p className="mt-1 text-xs text-emerald-700">Revenu propre de JIMI Industrie uniquement</p>
          {comparison && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700">
              vs mois précédent : <DeltaBadge pct={comparison.deltaPct.jimiRevenue} />
            </div>
          )}
        </div>
      </div>

      {/* Valeur du stock : totalement séparée des deux indicateurs ci-dessus
         — c'est l'état du catalogue MAINTENANT (pas encore vendu/loué),
         jamais une transaction réalisée. Ne jamais l'additionner au CA. */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <div className="mb-2 flex items-center gap-2">
          <Package size={16} className="text-amber-700" />
          <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
            Valeur du stock (catalogue non vendu — jamais une transaction réalisée)
          </p>
        </div>
        <p className="text-2xl font-bold text-amber-900">{formatDA(stockValue?.totalValue ?? 0)}</p>
        <div className="mt-2 grid grid-cols-1 gap-2 text-xs text-amber-800 sm:grid-cols-3">
          <div>
            Machines : {formatDA(stockValue?.machines.value ?? 0)} ({stockValue?.machines.count ?? 0})
            {Boolean(stockValue?.machines.priceOnRequestCount) && (
              <span className="text-amber-600"> · {stockValue?.machines.priceOnRequestCount} sur demande</span>
            )}
          </div>
          <div>
            Pièces : {formatDA(stockValue?.parts.value ?? 0)} ({stockValue?.parts.count ?? 0})
            {Boolean(stockValue?.parts.priceOnRequestCount) && (
              <span className="text-amber-600"> · {stockValue?.parts.priceOnRequestCount} sur demande</span>
            )}
          </div>
          <div>
            Immobilier : {formatDA(stockValue?.realEstate.value ?? 0)} ({stockValue?.realEstate.count ?? 0})
            {Boolean(stockValue?.realEstate.priceOnRequestCount) && (
              <span className="text-amber-600"> · {stockValue?.realEstate.priceOnRequestCount} sur demande</span>
            )}
          </div>
        </div>
      </div>

      {comparison && (
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
            Comparaison {formatMonth(comparison.month)} / {formatMonth(comparison.previousMonth)}
          </p>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-[var(--color-text-muted)]">Valeur des transactions</p>
              <p className="font-semibold text-[var(--color-ink)]">
                {formatDA(comparison.current.transactionValue)}{" "}
                <span className="text-xs text-[var(--color-text-muted)]">
                  (préc. {formatDA(comparison.previous.transactionValue)})
                </span>
              </p>
            </div>
            <div>
              <p className="text-[var(--color-text-muted)]">Chiffre d&apos;affaires JIMI</p>
              <p className="font-semibold text-[var(--color-ink)]">
                {formatDA(comparison.current.jimiRevenue)}{" "}
                <span className="text-xs text-[var(--color-text-muted)]">
                  (préc. {formatDA(comparison.previous.jimiRevenue)})
                </span>
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
            Valeur des transactions par catégorie
          </p>
          <dl className="space-y-1.5 text-sm">
            {SALE_CATEGORY_OPTIONS.map((c) => (
              <div key={c} className="flex justify-between gap-2">
                <dt className="text-[var(--color-text-muted)]">{CATEGORY_LABELS[c]}</dt>
                <dd className="font-medium text-[var(--color-ink)]">{formatDA(summary?.byCategory[c] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
            Chiffre d&apos;affaires JIMI par catégorie
          </p>
          <dl className="space-y-1.5 text-sm">
            {REVENUE_CATEGORY_OPTIONS.map((c) => (
              <div key={c} className="flex justify-between gap-2">
                <dt className="text-[var(--color-text-muted)]">{CATEGORY_LABELS[c]}</dt>
                <dd className="font-medium text-[var(--color-ink)]">{formatDA(summary?.byCategory[c] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {monthly.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-white">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] text-start text-xs uppercase tracking-wide text-[var(--color-text-muted)]">
                <th className="px-4 py-3 text-start">Mois</th>
                <th className="px-4 py-3 text-start">Valeur des transactions</th>
                <th className="px-4 py-3 text-start">CA JIMI</th>
              </tr>
            </thead>
            <tbody>
              {monthly
                .slice()
                .reverse()
                .map((m) => (
                  <tr key={m.month} className="border-b border-[var(--color-border)] last:border-0">
                    <td className="px-4 py-2.5 font-medium text-[var(--color-ink)]">{formatMonth(m.month)}</td>
                    <td className="px-4 py-2.5 text-sky-700">{formatDA(m.transactionValue)}</td>
                    <td className="px-4 py-2.5 text-emerald-700">{formatDA(m.jimiRevenue)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] text-start text-xs uppercase tracking-wide text-[var(--color-text-muted)]">
              <th className="px-4 py-3 text-start">Date</th>
              <th className="px-4 py-3 text-start">Indicateur</th>
              <th className="px-4 py-3 text-start">Catégorie</th>
              <th className="px-4 py-3 text-start">Référence</th>
              <th className="px-4 py-3 text-end">Montant</th>
            </tr>
          </thead>
          <tbody>
            {transactions.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-[var(--color-text-muted)]">
                  Aucune transaction enregistrée pour le moment.
                </td>
              </tr>
            )}
            {transactions.map((t) => (
              <tr key={t.id} className="border-b border-[var(--color-border)] last:border-0">
                <td className="px-4 py-2.5">{new Date(t.date).toLocaleDateString("fr-FR")}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      t.kind === "sale" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {t.kind === "sale" ? <TrendingUp size={11} /> : <Wallet size={11} />}
                    {t.kind === "sale" ? "Transaction" : "CA JIMI"}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-[var(--color-text-muted)]">{CATEGORY_LABELS[t.category]}</td>
                <td className="px-4 py-2.5">{t.reference}</td>
                <td className="px-4 py-2.5 text-end font-semibold text-[var(--color-ink)]">{formatDA(t.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
