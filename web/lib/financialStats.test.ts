import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  computePeriodRange,
  summarizeTransactions,
  monthlyBreakdown,
  compareToPreviousMonth,
} from "@/lib/financialStats";
import type { Transaction } from "@/lib/transactions";

function tx(overrides: Partial<Transaction> & { kind: Transaction["kind"]; category: Transaction["category"] }): Transaction {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    kind: overrides.kind,
    category: overrides.category,
    amount: overrides.amount ?? 0,
    date: overrides.date ?? "2026-01-01",
    reference: overrides.reference ?? "ref",
    relatedCollection: overrides.relatedCollection ?? null,
    relatedId: overrides.relatedId ?? null,
    notes: overrides.notes ?? null,
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

describe("computePeriodRange", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-18T12:00:00.000Z")); // un mercredi
  });
  afterEach(() => vi.useRealTimers());

  it("today : même date de début et de fin", () => {
    expect(computePeriodRange("today")).toEqual({ start: "2026-03-18", end: "2026-03-18" });
  });

  it("week : du lundi de la semaine courante à aujourd'hui", () => {
    expect(computePeriodRange("week")).toEqual({ start: "2026-03-16", end: "2026-03-18" });
  });

  it("month : du 1er du mois courant à aujourd'hui", () => {
    expect(computePeriodRange("month")).toEqual({ start: "2026-03-01", end: "2026-03-18" });
  });

  it("last_month : le mois complet précédent", () => {
    expect(computePeriodRange("last_month")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });

  it("custom : utilise les dates fournies telles quelles", () => {
    expect(computePeriodRange("custom", { start: "2026-01-01", end: "2026-01-31" })).toEqual({
      start: "2026-01-01",
      end: "2026-01-31",
    });
  });

  it("custom : remet les dates dans l'ordre si inversées par erreur", () => {
    expect(computePeriodRange("custom", { start: "2026-01-31", end: "2026-01-01" })).toEqual({
      start: "2026-01-01",
      end: "2026-01-31",
    });
  });

  it("custom sans dates fournies : retombe sur aujourd'hui plutôt que de planter", () => {
    expect(computePeriodRange("custom")).toEqual({ start: "2026-03-18", end: "2026-03-18" });
  });
});

describe("summarizeTransactions", () => {
  // Les deux indicateurs doivent toujours rester séparés, même dans un
  // calcul qui mélange volontairement les deux kinds en entrée.
  it("sépare strictement la valeur des transactions (sale) du chiffre d'affaires JIMI (revenue)", () => {
    const transactions = [
      tx({ kind: "sale", category: "machine", amount: 2_000_000, date: "2026-03-05" }),
      tx({ kind: "sale", category: "part", amount: 50_000, date: "2026-03-10" }),
      tx({ kind: "revenue", category: "maintenance", amount: 30_000, date: "2026-03-12" }),
      tx({ kind: "revenue", category: "commission", amount: 10_000, date: "2026-03-15" }),
    ];
    const summary = summarizeTransactions(transactions, { start: "2026-03-01", end: "2026-03-31" });

    expect(summary.transactionValueTotal).toBe(2_050_000);
    expect(summary.jimiRevenueTotal).toBe(40_000);
    expect(summary.transactionCount).toBe(4);
  });

  it("ignore les transactions hors de la période demandée", () => {
    const transactions = [
      tx({ kind: "sale", category: "machine", amount: 1_000_000, date: "2026-02-28" }),
      tx({ kind: "sale", category: "machine", amount: 500_000, date: "2026-03-01" }),
    ];
    const summary = summarizeTransactions(transactions, { start: "2026-03-01", end: "2026-03-31" });
    expect(summary.transactionValueTotal).toBe(500_000);
    expect(summary.transactionCount).toBe(1);
  });

  it("répartit correctement par catégorie", () => {
    const transactions = [
      tx({ kind: "sale", category: "machine", amount: 100, date: "2026-03-01" }),
      tx({ kind: "sale", category: "machine", amount: 200, date: "2026-03-02" }),
      tx({ kind: "sale", category: "real_estate_rental", amount: 50, date: "2026-03-03" }),
    ];
    const summary = summarizeTransactions(transactions, { start: "2026-03-01", end: "2026-03-31" });
    expect(summary.byCategory.machine).toBe(300);
    expect(summary.byCategory.real_estate_rental).toBe(50);
    expect(summary.byCategory.commission).toBe(0);
  });
});

describe("monthlyBreakdown", () => {
  it("agrège par mois calendaire, triés du plus ancien au plus récent", () => {
    const transactions = [
      tx({ kind: "sale", category: "machine", amount: 100, date: "2026-02-15" }),
      tx({ kind: "revenue", category: "service", amount: 10, date: "2026-01-10" }),
      tx({ kind: "sale", category: "part", amount: 20, date: "2026-01-20" }),
    ];
    const points = monthlyBreakdown(transactions);
    expect(points.map((p) => p.month)).toEqual(["2026-01", "2026-02"]);
    expect(points[0]).toMatchObject({ transactionValue: 20, jimiRevenue: 10 });
    expect(points[1]).toMatchObject({ transactionValue: 100, jimiRevenue: 0 });
  });
});

describe("compareToPreviousMonth", () => {
  it("calcule la variation en % par rapport au mois précédent", () => {
    const transactions = [
      tx({ kind: "revenue", category: "service", amount: 100_000, date: "2026-02-10" }),
      tx({ kind: "revenue", category: "service", amount: 150_000, date: "2026-03-10" }),
    ];
    const comparison = compareToPreviousMonth(transactions, "2026-03");
    expect(comparison.current.jimiRevenue).toBe(150_000);
    expect(comparison.previous.jimiRevenue).toBe(100_000);
    expect(comparison.deltaPct.jimiRevenue).toBe(50);
  });

  it("renvoie null (jamais une valeur inventée) quand le mois précédent est à zéro", () => {
    const transactions = [tx({ kind: "sale", category: "machine", amount: 500_000, date: "2026-03-10" })];
    const comparison = compareToPreviousMonth(transactions, "2026-03");
    expect(comparison.previous.transactionValue).toBe(0);
    expect(comparison.deltaPct.transactionValue).toBeNull();
  });
});
