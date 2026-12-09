import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import {
  getOperationsByConversation,
  getAllOperations,
  getOperationById,
  replaceProposedOperations,
  updateOperation,
  emptyOperationFields,
  computeConversionStatus,
  type NewOperationInput,
} from "@/lib/commercialOperations";

const DATA_DIR = path.join(os.tmpdir(), "jimi-commercial-operations-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function makeInput(overrides: Partial<NewOperationInput> = {}): NewOperationInput {
  return {
    conversationId: "conv-1",
    contactPhone: "213654486224",
    contactName: "Client Test",
    kind: "sell_machine",
    fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" },
    missingFields: [],
    photos: [],
    possibleDuplicate: null,
    ...overrides,
  };
}

describe("commercialOperations store", () => {
  it("replaceProposedOperations crée les propositions d'une conversation", async () => {
    const created = await replaceProposedOperations("conv-1", [makeInput()]);
    expect(created).toHaveLength(1);
    expect(created[0].status).toBe("proposed");

    const fetched = await getOperationsByConversation("conv-1");
    expect(fetched).toHaveLength(1);
    expect(fetched[0].fields.brand).toBe("Haitian");
  });

  // Scénario 1 : conversation multi-intentions — plusieurs opérations
  // distinctes créées sans fusion de leurs champs.
  it("une seule analyse peut créer plusieurs opérations distinctes (multi-intentions)", async () => {
    const created = await replaceProposedOperations("conv-multi", [
      makeInput({
        conversationId: "conv-multi",
        kind: "sell_machine",
        fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" },
      }),
      makeInput({ conversationId: "conv-multi", kind: "buy_part", fields: { ...emptyOperationFields(), partReference: "SSR-40LA" } }),
      makeInput({
        conversationId: "conv-multi",
        kind: "buy_machine",
        fields: { ...emptyOperationFields(), machineType: "presse à injection" },
      }),
    ]);
    expect(created).toHaveLength(3);
    expect(created.map((op) => op.kind).sort()).toEqual(["buy_machine", "buy_part", "sell_machine"]);
    // Les champs de chaque opération restent strictement ceux de son intention.
    const sell = created.find((op) => op.kind === "sell_machine")!;
    expect(sell.fields.partReference).toBe("");
    const buyPart = created.find((op) => op.kind === "buy_part")!;
    expect(buyPart.fields.brand).toBe("");
  });

  // Scénario 8 : conversion partielle puis reprise — relancer l'analyse ne
  // doit jamais retoucher les opérations déjà décidées (créées/ignorées).
  it("une reprise d'analyse ne touche jamais les opérations déjà créées ou ignorées", async () => {
    const initial = await replaceProposedOperations("conv-partial", [
      makeInput({ conversationId: "conv-partial", kind: "sell_machine" }),
      makeInput({ conversationId: "conv-partial", kind: "buy_part", fields: { ...emptyOperationFields(), partReference: "SSR-40LA" } }),
    ]);
    const [opA, opB] = initial;

    await updateOperation(opA.id, { status: "created", resultRef: { collection: "machines", id: "m-1" } });
    await updateOperation(opB.id, { status: "ignored" });

    // Nouvelle analyse de la même conversation : un 3ème besoin détecté.
    const afterResume = await replaceProposedOperations("conv-partial", [
      makeInput({ conversationId: "conv-partial", kind: "service", fields: { ...emptyOperationFields(), issueDescription: "Panne moteur" } }),
    ]);

    expect(afterResume).toHaveLength(3);
    const created = afterResume.find((op) => op.id === opA.id);
    const ignored = afterResume.find((op) => op.id === opB.id);
    const freshlyProposed = afterResume.find((op) => op.kind === "service");

    expect(created?.status).toBe("created");
    expect(created?.resultRef).toEqual({ collection: "machines", id: "m-1" });
    expect(ignored?.status).toBe("ignored");
    expect(freshlyProposed?.status).toBe("proposed");
  });

  it("updateOperation fusionne les champs modifiés sans perdre les autres", async () => {
    const [op] = await replaceProposedOperations("conv-edit", [makeInput({ conversationId: "conv-edit" })]);
    // Le store fusionne lui-même avec les champs existants (voir dbUpdate/
    // fileUpdate) — seul l'appelant (la route API) est responsable du
    // typage "partiel" de ce qu'il envoie, voir OperationFields cast.
    const updated = await updateOperation(op.id, { fields: { ...op.fields, location: "Alger" } });
    expect(updated?.fields.location).toBe("Alger");
    expect(updated?.fields.brand).toBe("Haitian");
  });

  it("getOperationById renvoie null pour un id inconnu", async () => {
    expect(await getOperationById("inconnu")).toBeNull();
  });

  it("getAllOperations retourne les opérations de toutes les conversations", async () => {
    await replaceProposedOperations("conv-a", [makeInput({ conversationId: "conv-a" })]);
    await replaceProposedOperations("conv-b", [makeInput({ conversationId: "conv-b" })]);
    const all = await getAllOperations();
    expect(all.map((op) => op.conversationId).sort()).toEqual(["conv-a", "conv-b"]);
  });
});

describe("computeConversionStatus", () => {
  it("not_processed : aucune opération, aucune extraction en direct", () => {
    expect(computeConversionStatus([], false)).toBe("not_processed");
  });

  it("extracted : aucune opération mais des infos déjà extraites en direct", () => {
    expect(computeConversionStatus([], true)).toBe("extracted");
  });

  it("pending_review : des propositions existent, aucune encore créée", () => {
    const op = { status: "proposed" } as Parameters<typeof computeConversionStatus>[0][number];
    expect(computeConversionStatus([op], false)).toBe("pending_review");
  });

  it("partially_converted : certaines créées, d'autres encore proposées", () => {
    const ops = [{ status: "created" }, { status: "proposed" }] as Parameters<typeof computeConversionStatus>[0];
    expect(computeConversionStatus(ops, false)).toBe("partially_converted");
  });

  it("converted : plus aucune proposition en attente", () => {
    const ops = [{ status: "created" }, { status: "ignored" }] as Parameters<typeof computeConversionStatus>[0];
    expect(computeConversionStatus(ops, false)).toBe("converted");
  });
});
