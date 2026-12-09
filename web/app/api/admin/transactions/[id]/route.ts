import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import {
  getTransactionById,
  updateTransaction,
  deleteTransaction,
  SALE_CATEGORIES,
  REVENUE_CATEGORIES,
  type TransactionKind,
  type TransactionCategory,
  type TransactionPatch,
} from "@/lib/transactions";

const VALID_KINDS: TransactionKind[] = ["sale", "revenue"];

function isValidCategoryForKind(kind: TransactionKind, category: TransactionCategory): boolean {
  return kind === "sale" ? SALE_CATEGORIES.includes(category) : REVENUE_CATEGORIES.includes(category);
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const existing = await getTransactionById(id);
  if (!existing) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const patch: TransactionPatch = {};
  if (typeof body.kind === "string") {
    if (!VALID_KINDS.includes(body.kind as TransactionKind)) {
      return NextResponse.json({ error: "invalid_kind" }, { status: 400 });
    }
    patch.kind = body.kind as TransactionKind;
  }
  if (typeof body.category === "string") {
    // Si le kind change dans le même appel, on valide contre le nouveau ;
    // sinon on valide contre le kind actuel de l'enregistrement — jamais
    // une catégorie "revenue" sur une transaction "sale" par erreur de
    // saisie, qui fausserait silencieusement les deux indicateurs.
    const kind = patch.kind ?? existing.kind;
    if (!isValidCategoryForKind(kind, body.category as TransactionCategory)) {
      return NextResponse.json({ error: "invalid_category" }, { status: 400 });
    }
    patch.category = body.category as TransactionCategory;
  }
  if (body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "invalid_amount" }, { status: 400 });
    }
    patch.amount = amount;
  }
  if (typeof body.date === "string") {
    const date = body.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "invalid_date" }, { status: 400 });
    }
    patch.date = date;
  }
  if (typeof body.reference === "string") {
    const reference = body.reference.trim().slice(0, 200);
    if (!reference) {
      return NextResponse.json({ error: "missing_reference" }, { status: 400 });
    }
    patch.reference = reference;
  }
  if (typeof body.notes === "string") patch.notes = body.notes.trim().slice(0, 1000) || null;

  // Si seul le kind change (sans nouvelle catégorie fournie), l'ancienne
  // catégorie peut devenir incompatible — on le vérifie après fusion plutôt
  // que de laisser un enregistrement mélanger les deux indicateurs.
  const finalKind = patch.kind ?? existing.kind;
  const finalCategory = patch.category ?? existing.category;
  if (!isValidCategoryForKind(finalKind, finalCategory)) {
    return NextResponse.json({ error: "invalid_category" }, { status: 400 });
  }

  const transaction = await updateTransaction(id, patch);
  if (!transaction) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, transaction });
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  await deleteTransaction(id);
  return NextResponse.json({ ok: true });
}
