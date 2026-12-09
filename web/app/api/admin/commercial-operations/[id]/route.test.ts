import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { CommercialOperation, OperationPatch } from "@/lib/commercialOperations";
import type { ConfirmResult } from "@/lib/commercialOperationsRouting";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { getOperationById, updateOperation } = vi.hoisted(() => ({
  getOperationById: vi.fn<(id: string) => Promise<CommercialOperation | null>>(),
  updateOperation: vi.fn<(id: string, patch: OperationPatch) => Promise<CommercialOperation | null>>(),
}));
vi.mock("@/lib/commercialOperations", () => ({ getOperationById, updateOperation }));

const { createFromOperation } = vi.hoisted(() => ({
  createFromOperation: vi.fn<(op: CommercialOperation) => Promise<ConfirmResult>>(),
}));
vi.mock("@/lib/commercialOperationsRouting", () => ({ createFromOperation }));

const { PATCH } = await import("@/app/api/admin/commercial-operations/[id]/route");

function makeOperation(overrides: Partial<CommercialOperation> = {}): CommercialOperation {
  return {
    id: "op-1",
    conversationId: "conv-1",
    contactPhone: "0654486224",
    contactName: "Karim",
    kind: "sell_machine",
    status: "proposed",
    fields: {
      brand: "Haitian",
      model: "MA1200",
      partReference: "",
      machineType: "",
      requestedTonnage: "",
      detectedTonnageFromPhoto: "",
      tonnage: "120",
      condition: "occasion",
      location: "Alger",
      quantity: "",
      price: "",
      description: "",
      issueDescription: "",
      title: "",
      propertyKind: "",
      surface: "",
      activity: "non precise",
    },
    missingFields: [],
    photos: [],
    selectedPhotos: [],
    possibleDuplicate: null,
    resultRef: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function patchRequest(id: string, body: unknown) {
  return PATCH(
    new NextRequest(`https://www.jimi-industrie.com/api/admin/commercial-operations/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
}

beforeEach(() => {
  isAdminAuthenticated.mockReset().mockResolvedValue(true);
  getOperationById.mockReset();
  updateOperation.mockReset();
  createFromOperation.mockReset();
});

describe("PATCH /api/admin/commercial-operations/[id]", () => {
  it("rejette sans authentification admin", async () => {
    isAdminAuthenticated.mockResolvedValue(false);
    const res = await patchRequest("op-1", { action: "ignore" });
    expect(res.status).toBe(401);
  });

  it("400 sur une action invalide", async () => {
    const res = await patchRequest("op-1", { action: "publish" });
    expect(res.status).toBe(400);
  });

  it("404 si l'opération n'existe pas", async () => {
    getOperationById.mockResolvedValue(null);
    const res = await patchRequest("op-x", { action: "ignore" });
    expect(res.status).toBe(404);
  });

  // Scénario 5 : une opération déjà décidée (créée ou ignorée) ne doit
  // jamais être re-déclenchée — ni recréée, ni réécrasée silencieusement.
  it("409 already_decided sur une opération déjà créée, sans appeler createFromOperation", async () => {
    getOperationById.mockResolvedValue(makeOperation({ status: "created", resultRef: { collection: "machines", id: "m-1" } }));

    const res = await patchRequest("op-1", { action: "confirm" });

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe("already_decided");
    expect(createFromOperation).not.toHaveBeenCalled();
    expect(updateOperation).not.toHaveBeenCalled();
  });

  it("409 already_decided sur une opération déjà ignorée, même pour une action 'save'", async () => {
    getOperationById.mockResolvedValue(makeOperation({ status: "ignored" }));
    const res = await patchRequest("op-1", { action: "save", fields: { location: "Oran" } });
    expect(res.status).toBe(409);
    expect(updateOperation).not.toHaveBeenCalled();
  });

  it("'ignore' marque l'opération comme ignorée sans jamais créer d'enregistrement réel", async () => {
    getOperationById.mockResolvedValue(makeOperation());
    updateOperation.mockResolvedValue(makeOperation({ status: "ignored" }));

    const res = await patchRequest("op-1", { action: "ignore" });

    expect(res.status).toBe(200);
    expect(updateOperation).toHaveBeenCalledWith("op-1", { status: "ignored" });
    expect(createFromOperation).not.toHaveBeenCalled();
  });

  it("'save' enregistre les modifications sans jamais créer d'enregistrement réel", async () => {
    getOperationById.mockResolvedValue(makeOperation());
    updateOperation.mockResolvedValue(makeOperation({ fields: { ...makeOperation().fields, location: "Oran" } }));

    const res = await patchRequest("op-1", { action: "save", fields: { location: "Oran" }, selectedPhotos: ["https://cdn/a.jpg"] });

    expect(res.status).toBe(200);
    expect(updateOperation).toHaveBeenCalledWith("op-1", {
      fields: { location: "Oran" },
      selectedPhotos: ["https://cdn/a.jpg"],
    });
    expect(createFromOperation).not.toHaveBeenCalled();
  });

  // Scénario 6 (reprise) : "confirm" avec des informations manquantes ne
  // crée rien et renvoie l'erreur précise plutôt que d'inventer une valeur.
  it("'confirm' avec informations manquantes : ne crée rien, renvoie les erreurs de validation", async () => {
    const op = makeOperation();
    getOperationById.mockResolvedValue(op);
    updateOperation.mockResolvedValueOnce(op);
    createFromOperation.mockResolvedValue({
      ok: false,
      errors: [{ field: "tonnage", message: "Le tonnage (nombre) est requis." }],
    });

    const res = await patchRequest("op-1", { action: "confirm" });

    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toBe("validation_failed");
    expect(json.errors).toEqual([{ field: "tonnage", message: "Le tonnage (nombre) est requis." }]);
    // Seul le "save" implicite des modifications a eu lieu, jamais le
    // passage au statut "created".
    expect(updateOperation).toHaveBeenCalledTimes(1);
  });

  it("'confirm' réussi : sauvegarde les modifications puis marque l'opération comme créée avec sa référence réelle", async () => {
    const op = makeOperation();
    getOperationById.mockResolvedValue(op);
    updateOperation.mockResolvedValueOnce(op).mockResolvedValueOnce({ ...op, status: "created" });
    createFromOperation.mockResolvedValue({ ok: true, resultRef: { collection: "machines", id: "m-42" } });

    const res = await patchRequest("op-1", { action: "confirm", fields: { location: "Oran" } });

    expect(res.status).toBe(200);
    expect(updateOperation).toHaveBeenNthCalledWith(1, "op-1", { fields: { location: "Oran" } });
    expect(updateOperation).toHaveBeenNthCalledWith(2, "op-1", {
      status: "created",
      resultRef: { collection: "machines", id: "m-42" },
    });
  });

  // Risque résiduel traité après l'audit : un doublon potentiel ne doit
  // jamais être créé silencieusement, mais ne doit jamais non plus bloquer
  // définitivement l'opération — une confirmation explicite suffit.
  describe("doublon potentiel : confirmation explicite requise avant création", () => {
    const duplicate = { collection: "machines" as const, id: "m-existing", label: "Haitian MA1200 (pending)" };

    it("'confirm' sans confirmDuplicate sur une opération avec doublon potentiel : ne crée rien, renvoie le doublon", async () => {
      const op = makeOperation({ possibleDuplicate: duplicate });
      getOperationById.mockResolvedValue(op);
      updateOperation.mockResolvedValueOnce(op);

      const res = await patchRequest("op-1", { action: "confirm" });

      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.error).toBe("duplicate_confirmation_required");
      expect(json.duplicate).toEqual(duplicate);
      // Jamais de création réelle sans confirmation explicite, mais pas non
      // plus de changement d'état définitif : l'opération reste "proposed".
      expect(createFromOperation).not.toHaveBeenCalled();
      expect(updateOperation).toHaveBeenCalledTimes(1);
    });

    it("'confirm' avec confirmDuplicate: true : crée malgré le doublon, sans jamais bloquer l'admin", async () => {
      const op = makeOperation({ possibleDuplicate: duplicate });
      getOperationById.mockResolvedValue(op);
      updateOperation.mockResolvedValueOnce(op).mockResolvedValueOnce({ ...op, status: "created" });
      createFromOperation.mockResolvedValue({ ok: true, resultRef: { collection: "machines", id: "m-99" } });

      const res = await patchRequest("op-1", { action: "confirm", confirmDuplicate: true });

      expect(res.status).toBe(200);
      expect(createFromOperation).toHaveBeenCalledTimes(1);
      expect(updateOperation).toHaveBeenNthCalledWith(2, "op-1", {
        status: "created",
        resultRef: { collection: "machines", id: "m-99" },
      });
    });

    it("'confirm' sans doublon potentiel : ne demande jamais de confirmation supplémentaire (pas de régression)", async () => {
      const op = makeOperation({ possibleDuplicate: null });
      getOperationById.mockResolvedValue(op);
      updateOperation.mockResolvedValueOnce(op).mockResolvedValueOnce({ ...op, status: "created" });
      createFromOperation.mockResolvedValue({ ok: true, resultRef: { collection: "machines", id: "m-100" } });

      const res = await patchRequest("op-1", { action: "confirm" });

      expect(res.status).toBe(200);
      expect(createFromOperation).toHaveBeenCalledTimes(1);
    });
  });
});
