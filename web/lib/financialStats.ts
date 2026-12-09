import {
  type Transaction,
  type TransactionCategory,
  SALE_CATEGORIES,
  REVENUE_CATEGORIES,
} from "@/lib/transactions";
import type { Machine, Part } from "@/lib/types";
import type { RealEstateListing } from "@/lib/realEstateStore";

/**
 * Calculs purs (aucun accès réseau/stockage) sur le journal des
 * transactions — voir lib/transactions.ts pour la distinction stricte entre
 * les deux indicateurs : "sale" (valeur des transactions, indicateur A) et
 * "revenue" (chiffre d'affaires JIMI, indicateur B), jamais confondus ici.
 */

export type PeriodPreset = "today" | "week" | "month" | "last_month" | "year" | "last_year" | "custom";

export interface PeriodRange {
  /** Date de début incluse, format YYYY-MM-DD. */
  start: string;
  /** Date de fin incluse, format YYYY-MM-DD. */
  end: string;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfWeek(d: Date): Date {
  const copy = new Date(d);
  const day = copy.getUTCDay(); // 0 = dimanche
  const diffToMonday = day === 0 ? 6 : day - 1;
  copy.setUTCDate(copy.getUTCDate() - diffToMonday);
  return copy;
}

/** Résout un préréglage de période en une plage de dates concrète. Pour
 *  "custom", `custom` doit fournir start/end (sinon on retombe sur
 *  "aujourd'hui" plutôt que de planter). */
export function computePeriodRange(preset: PeriodPreset, custom?: { start?: string; end?: string }): PeriodRange {
  const now = new Date();
  const today = toIsoDate(now);

  if (preset === "custom") {
    if (custom?.start && custom?.end) {
      // L'admin peut inverser les deux bornes par erreur — on les remet
      // dans l'ordre plutôt que de renvoyer une plage vide inattendue.
      return custom.start <= custom.end
        ? { start: custom.start, end: custom.end }
        : { start: custom.end, end: custom.start };
    }
    return { start: today, end: today };
  }

  if (preset === "today") return { start: today, end: today };

  if (preset === "week") return { start: toIsoDate(startOfWeek(now)), end: today };

  if (preset === "month") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { start: toIsoDate(start), end: today };
  }

  if (preset === "last_month") {
    const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const lastMonthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    return { start: toIsoDate(lastMonthStart), end: toIsoDate(lastMonthEnd) };
  }

  if (preset === "year") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    return { start: toIsoDate(start), end: today };
  }

  // "last_year"
  const lastYearStart = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1));
  const lastYearEnd = new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 31));
  return { start: toIsoDate(lastYearStart), end: toIsoDate(lastYearEnd) };
}

function inRange(date: string, range: PeriodRange): boolean {
  return date >= range.start && date <= range.end;
}

export interface FinancialSummary {
  range: PeriodRange;
  /** Indicateur A — somme des transactions "sale" dans la période. */
  transactionValueTotal: number;
  /** Indicateur B — somme des transactions "revenue" dans la période. */
  jimiRevenueTotal: number;
  byCategory: Record<TransactionCategory, number>;
  transactionCount: number;
}

function emptyByCategory(): Record<TransactionCategory, number> {
  const entries = [...SALE_CATEGORIES, ...REVENUE_CATEGORIES].map((c) => [c, 0] as const);
  return Object.fromEntries(entries) as Record<TransactionCategory, number>;
}

/** Résume les transactions d'une période — toujours les deux indicateurs
 *  séparément, jamais un total combiné qui les confondrait. */
export function summarizeTransactions(transactions: Transaction[], range: PeriodRange): FinancialSummary {
  const byCategory = emptyByCategory();
  let transactionValueTotal = 0;
  let jimiRevenueTotal = 0;
  let transactionCount = 0;

  for (const t of transactions) {
    if (!inRange(t.date, range)) continue;
    transactionCount += 1;
    byCategory[t.category] += t.amount;
    if (t.kind === "sale") transactionValueTotal += t.amount;
    else jimiRevenueTotal += t.amount;
  }

  return { range, transactionValueTotal, jimiRevenueTotal, byCategory, transactionCount };
}

export interface MonthlyPoint {
  /** Mois au format YYYY-MM. */
  month: string;
  transactionValue: number;
  jimiRevenue: number;
}

/** Agrège tout l'historique par mois calendaire (YYYY-MM), triés du plus
 *  ancien au plus récent — sert à la fois à "chiffre d'affaires par mois"
 *  et "valeur des transactions par mois". */
export function monthlyBreakdown(transactions: Transaction[]): MonthlyPoint[] {
  const byMonth = new Map<string, MonthlyPoint>();
  for (const t of transactions) {
    const month = t.date.slice(0, 7);
    const point = byMonth.get(month) ?? { month, transactionValue: 0, jimiRevenue: 0 };
    if (t.kind === "sale") point.transactionValue += t.amount;
    else point.jimiRevenue += t.amount;
    byMonth.set(month, point);
  }
  return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export interface MonthComparison {
  month: string;
  previousMonth: string;
  current: { transactionValue: number; jimiRevenue: number };
  previous: { transactionValue: number; jimiRevenue: number };
  /** Variation en % par rapport au mois précédent — null si le mois
   *  précédent est à zéro (une division par zéro n'a pas de sens ici,
   *  jamais une valeur inventée du type "+100%"). */
  deltaPct: { transactionValue: number | null; jimiRevenue: number | null };
}

function previousMonthOf(monthIso: string): string {
  const [year, month] = monthIso.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function pctDelta(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/** Compare un mois donné (par défaut le mois courant) à celui qui le
 *  précède directement — pour "comparaison avec le mois précédent". */
export function compareToPreviousMonth(transactions: Transaction[], monthIso?: string): MonthComparison {
  const month = monthIso ?? toIsoDate(new Date()).slice(0, 7);
  const previousMonth = previousMonthOf(month);
  const points = monthlyBreakdown(transactions);
  const current = points.find((p) => p.month === month) ?? { transactionValue: 0, jimiRevenue: 0 };
  const previous = points.find((p) => p.month === previousMonth) ?? { transactionValue: 0, jimiRevenue: 0 };

  return {
    month,
    previousMonth,
    current: { transactionValue: current.transactionValue, jimiRevenue: current.jimiRevenue },
    previous: { transactionValue: previous.transactionValue, jimiRevenue: previous.jimiRevenue },
    deltaPct: {
      transactionValue: pctDelta(current.transactionValue, previous.transactionValue),
      jimiRevenue: pctDelta(current.jimiRevenue, previous.jimiRevenue),
    },
  };
}

// ---- Valeur du stock (catalogue non vendu) --------------------------------
//
// Totalement indépendante du journal des transactions ci-dessus : la valeur
// du stock est le prix affiché des annonces PAS ENCORE vendues/louées — un
// indicateur de catalogue, jamais une transaction réalisée. Ne jamais
// l'additionner aux indicateurs A/B : un bien en stock n'a généré aucun
// revenu tant qu'il n'a pas une transaction confirmée dans le journal.

const MACHINE_IN_STOCK_STATUSES: Machine["status"][] = ["draft", "pending", "published", "reserved"];
const PART_IN_STOCK_STATUSES: Part["status"][] = ["draft", "published", "reserved"];
const REAL_ESTATE_IN_STOCK_STATUSES: RealEstateListing["status"][] = ["draft", "pending", "published", "reserved"];

export interface StockValueBucket {
  count: number;
  value: number;
  /** Éléments en stock dont le prix est "sur demande" — jamais inclus dans
   *  `value` faute de montant réel, comptés ici séparément plutôt que
   *  silencieusement ignorés. */
  priceOnRequestCount: number;
}

export interface StockValueSummary {
  machines: StockValueBucket;
  parts: StockValueBucket;
  realEstate: StockValueBucket;
  totalValue: number;
}

function emptyBucket(): StockValueBucket {
  return { count: 0, value: 0, priceOnRequestCount: 0 };
}

/** Résume la valeur du catalogue non encore vendu/loué — machines, pièces et
 *  biens immobiliers "en stock" (voir les listes de statuts ci-dessus),
 *  jamais les éléments déjà vendus/loués/rejetés/archivés. */
export function computeStockValue(
  machines: Machine[],
  parts: Part[],
  realEstate: RealEstateListing[]
): StockValueSummary {
  const machinesBucket = emptyBucket();
  for (const m of machines) {
    if (!MACHINE_IN_STOCK_STATUSES.includes(m.status)) continue;
    machinesBucket.count += 1;
    if (m.priceOnRequest || !m.price) machinesBucket.priceOnRequestCount += 1;
    else machinesBucket.value += m.price;
  }

  const partsBucket = emptyBucket();
  for (const p of parts) {
    if (!PART_IN_STOCK_STATUSES.includes(p.status)) continue;
    partsBucket.count += 1;
    if (p.priceOnRequest || !p.price) partsBucket.priceOnRequestCount += 1;
    else partsBucket.value += p.price;
  }

  const realEstateBucket = emptyBucket();
  for (const r of realEstate) {
    if (!REAL_ESTATE_IN_STOCK_STATUSES.includes(r.status)) continue;
    realEstateBucket.count += 1;
    if (r.priceOnRequest || !r.price) realEstateBucket.priceOnRequestCount += 1;
    else realEstateBucket.value += r.price;
  }

  return {
    machines: machinesBucket,
    parts: partsBucket,
    realEstate: realEstateBucket,
    totalValue: machinesBucket.value + partsBucket.value + realEstateBucket.value,
  };
}
