import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import {
  getTransactions,
  addTransaction,
  SALE_CATEGORIES,
  REVENUE_CATEGORIES,
  type TransactionKind,
  type TransactionCategory,
} from "@/lib/transactions";
import { computePeriodRange, summarizeTransactions, monthlyBreakdown, compareToPreviousMonth, type PeriodPreset } from "@/lib/financialStats";

const VALID_KINDS: TransactionKind[] = ["sale", "revenue"];
const VALID_PRESETS: PeriodPreset[] = ["today", "week", "month", "last_month", "custom"];

function isValidCategoryForKind(kind: TransactionKind, category: TransactionCategory): boolean {
  return kind === "sale" ? SALE_CATEGORIES.includes(category) : REVENUE_CATEGORIES.includes(category);
}

/** Journal + statistiques financières (section Finances du Dashboard) —
 *  les deux indicateurs (valeur des transactions / chiffre d'affaires
 *  JIMI) restent strictement séparés à chaque étape, voir
 *  lib/financialStats.ts. */
export async function GET(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = request.nextUrl;
  const presetParam = searchParams.get("preset");
  const preset: PeriodPreset = VALID_PRESETS.includes(presetParam as PeriodPreset)
    ? (presetParam as PeriodPreset)
    : "month";
  const start = searchParams.get("start") ?? undefined;
  const end = searchParams.get("end") ?? undefined;

  const transactions = await getTransactions();
  const range = computePeriodRange(preset, { start, end });
  const summary = summarizeTransactions(transactions, range);
  const monthly = monthlyBreakdown(transactions);
  const comparison = compareToPreviousMonth(transactions);

  return NextResponse.json({ transactions, summary, monthly, comparison });
}

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const kind = body.kind as TransactionKind;
  if (!VALID_KINDS.includes(kind)) {
    return NextResponse.json({ error: "invalid_kind" }, { status: 400 });
  }
  const category = body.category as TransactionCategory;
  if (!isValidCategoryForKind(kind, category)) {
    return NextResponse.json({ error: "invalid_category" }, { status: 400 });
  }
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "invalid_amount" }, { status: 400 });
  }
  const date = typeof body.date === "string" ? body.date.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "invalid_date" }, { status: 400 });
  }
  const reference = typeof body.reference === "string" ? body.reference.trim().slice(0, 200) : "";
  if (!reference) {
    return NextResponse.json({ error: "missing_reference" }, { status: 400 });
  }

  const transaction = await addTransaction({
    kind,
    category,
    amount,
    date,
    reference,
    relatedCollection:
      body.relatedCollection === "machines" || body.relatedCollection === "parts" || body.relatedCollection === "realEstate"
        ? body.relatedCollection
        : null,
    relatedId: typeof body.relatedId === "string" && body.relatedId ? body.relatedId : null,
    notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null,
  });

  return NextResponse.json({ ok: true, transaction });
}
