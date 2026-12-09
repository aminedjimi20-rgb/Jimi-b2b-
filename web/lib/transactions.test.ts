import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import {
  getTransactions,
  getTransactionById,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  DuplicateTransactionError,
} from "@/lib/transactions";

const DATA_DIR = path.join(os.tmpdir(), "jimi-transactions-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

describe("transactions store", () => {
  it("addTransaction puis getTransactions : round-trip complet", async () => {
    const t = await addTransaction({
      kind: "sale",
      category: "machine",
      amount: 2_500_000,
      date: "2026-01-15",
      reference: "Haitian MA1200",
      relatedCollection: "machines",
      relatedId: "mach-1",
      notes: null,
    });
    const all = await getTransactions();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: t.id, kind: "sale", category: "machine", amount: 2_500_000 });
  });

  it("getTransactionById renvoie null pour un id inconnu", async () => {
    expect(await getTransactionById("inconnu")).toBeNull();
  });

  it("updateTransaction fusionne les champs modifiés sans perdre les autres", async () => {
    const t = await addTransaction({
      kind: "revenue",
      category: "maintenance",
      amount: 50_000,
      date: "2026-02-01",
      reference: "Intervention client X",
      relatedCollection: null,
      relatedId: null,
      notes: null,
    });
    const updated = await updateTransaction(t.id, { amount: 60_000 });
    expect(updated?.amount).toBe(60_000);
    expect(updated?.reference).toBe("Intervention client X");
  });

  it("deleteTransaction retire l'enregistrement", async () => {
    const t = await addTransaction({
      kind: "sale",
      category: "part",
      amount: 15_000,
      date: "2026-01-01",
      reference: "Pièce X",
      relatedCollection: null,
      relatedId: null,
      notes: null,
    });
    await deleteTransaction(t.id);
    expect(await getTransactionById(t.id)).toBeNull();
  });

  it("ne mélange jamais les transactions \"sale\" et \"revenue\" dans la même liste sans distinction de kind", async () => {
    await addTransaction({
      kind: "sale",
      category: "machine",
      amount: 1_000_000,
      date: "2026-03-01",
      reference: "Machine vendue",
      relatedCollection: null,
      relatedId: null,
      notes: null,
    });
    await addTransaction({
      kind: "revenue",
      category: "service",
      amount: 30_000,
      date: "2026-03-01",
      reference: "Prestation JIMI",
      relatedCollection: null,
      relatedId: null,
      notes: null,
    });
    const all = await getTransactions();
    expect(all.filter((t) => t.kind === "sale")).toHaveLength(1);
    expect(all.filter((t) => t.kind === "revenue")).toHaveLength(1);
  });

  // Anti-double-comptage : un même bien vendu (même relatedCollection +
  // relatedId) ne doit jamais générer deux transactions "sale" — la
  // deuxième tentative doit échouer plutôt que de doubler l'indicateur A.
  describe("anti-double-comptage", () => {
    it("refuse une deuxième transaction 'sale' pour le même enregistrement lié", async () => {
      await addTransaction({
        kind: "sale",
        category: "machine",
        amount: 2_500_000,
        date: "2026-01-15",
        reference: "Haitian MA1200",
        relatedCollection: "machines",
        relatedId: "mach-1",
        notes: null,
      });

      await expect(
        addTransaction({
          kind: "sale",
          category: "machine",
          amount: 2_600_000,
          date: "2026-01-16",
          reference: "Haitian MA1200 (encore)",
          relatedCollection: "machines",
          relatedId: "mach-1",
          notes: null,
        })
      ).rejects.toBeInstanceOf(DuplicateTransactionError);

      const all = await getTransactions();
      expect(all).toHaveLength(1);
    });

    it("autorise deux transactions 'sale' sans relatedId (saisies historiques libres)", async () => {
      await addTransaction({
        kind: "sale",
        category: "machine",
        amount: 1_000_000,
        date: "2026-01-01",
        reference: "Machine A",
        relatedCollection: null,
        relatedId: null,
        notes: null,
      });
      await addTransaction({
        kind: "sale",
        category: "machine",
        amount: 1_200_000,
        date: "2026-01-02",
        reference: "Machine B",
        relatedCollection: null,
        relatedId: null,
        notes: null,
      });
      expect(await getTransactions()).toHaveLength(2);
    });

    it("n'applique jamais le garde-fou à une transaction 'revenue' (jamais liée à un bien vendu)", async () => {
      await addTransaction({
        kind: "revenue",
        category: "maintenance",
        amount: 50_000,
        date: "2026-01-01",
        reference: "Intervention 1",
        relatedCollection: "machines",
        relatedId: "mach-9",
        notes: null,
      });
      await addTransaction({
        kind: "revenue",
        category: "maintenance",
        amount: 60_000,
        date: "2026-01-05",
        reference: "Intervention 2 (même machine)",
        relatedCollection: "machines",
        relatedId: "mach-9",
        notes: null,
      });
      expect(await getTransactions()).toHaveLength(2);
    });
  });
});
