import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Conversation } from "@/lib/types";
import type { ExtractedOperation } from "@/lib/ai/operationExtraction";
import type { DuplicateMatch, NewOperationInput } from "@/lib/commercialOperations";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { getConversationById } = vi.hoisted(() => ({
  getConversationById: vi.fn<(id: string) => Promise<Conversation | null>>(),
}));
vi.mock("@/lib/conversationsStore", () => ({ getConversationById }));

const { extractOperations } = vi.hoisted(() => ({
  extractOperations: vi.fn<(...args: unknown[]) => Promise<ExtractedOperation[]>>(),
}));
// On ne simule QUE l'appel IA (extractOperations) — assignPhotosToOperations
// reste la vraie implémentation déterministe, pour que les tests vérifient
// son comportement réel sur les messages de test, pas un double contrôlé.
vi.mock("@/lib/ai/operationExtraction", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/operationExtraction")>();
  return { ...actual, extractOperations };
});

const { replaceProposedOperations, emptyOperationFields } = vi.hoisted(() => {
  function empty() {
    return {
      brand: "",
      model: "",
      partReference: "",
      machineType: "",
      requestedTonnage: "",
      detectedTonnageFromPhoto: "",
      tonnage: "",
      condition: "non precise" as const,
      location: "",
      quantity: "",
      price: "",
      description: "",
      issueDescription: "",
      title: "",
      propertyKind: "",
      surface: "",
      activity: "non precise" as const,
    };
  }
  return {
    replaceProposedOperations: vi.fn<(conversationId: string, inputs: NewOperationInput[]) => Promise<unknown[]>>(),
    emptyOperationFields: vi.fn(empty),
  };
});
vi.mock("@/lib/commercialOperations", () => ({ replaceProposedOperations, emptyOperationFields }));

const { findPossibleDuplicate } = vi.hoisted(() => ({
  findPossibleDuplicate: vi.fn<(...args: unknown[]) => Promise<DuplicateMatch | null>>(),
}));
vi.mock("@/lib/commercialOperationsRouting", () => ({ findPossibleDuplicate }));

const { POST } = await import("@/app/api/admin/conversations/[id]/extract-operations/route");

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "conv-1",
    channel: "whatsapp",
    customerPhone: "213654486224",
    customerName: "Karim",
    status: "HUMAN_REQUIRED",
    language: "fr",
    category: null,
    score: "HOT",
    scoreReasons: [],
    qualification: {},
    summary: null,
    messages: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function postRequest(id: string) {
  return POST(new NextRequest(`https://www.jimi-industrie.com/api/admin/conversations/${id}/extract-operations`, { method: "POST" }), {
    params: Promise.resolve({ id }),
  });
}

beforeEach(() => {
  isAdminAuthenticated.mockReset().mockResolvedValue(true);
  getConversationById.mockReset();
  extractOperations.mockReset();
  replaceProposedOperations.mockReset().mockImplementation(async (_conversationId, inputs) =>
    inputs.map((input, i) => ({ ...input, id: `op-${i}`, status: "proposed" }))
  );
  findPossibleDuplicate.mockReset().mockResolvedValue(null);
});

describe("POST /api/admin/conversations/[id]/extract-operations", () => {
  it("rejette sans authentification admin", async () => {
    isAdminAuthenticated.mockResolvedValue(false);
    const res = await postRequest("conv-1");
    expect(res.status).toBe(401);
  });

  it("404 si la conversation n'existe pas", async () => {
    getConversationById.mockResolvedValue(null);
    const res = await postRequest("conv-x");
    expect(res.status).toBe(404);
  });

  it("409 si la conversation n'a pas de numéro WhatsApp (clé de contact indispensable)", async () => {
    getConversationById.mockResolvedValue(makeConversation({ customerPhone: null }));
    const res = await postRequest("conv-1");
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe("no_phone");
  });

  // Scénario 1 : conversation multi-intentions — l'IA détecte plusieurs
  // opérations distinctes, chacune devient une proposition séparée.
  it("multi-intentions : crée une proposition distincte par intention détectée", async () => {
    getConversationById.mockResolvedValue(makeConversation());
    extractOperations.mockResolvedValue([
      { kind: "sell_machine", fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" }, missingFields: [] },
      { kind: "buy_part", fields: { ...emptyOperationFields(), partReference: "SSR-40LA" }, missingFields: [] },
      { kind: "buy_machine", fields: { ...emptyOperationFields(), machineType: "presse à injection" }, missingFields: [] },
    ]);

    const res = await postRequest("conv-1");
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(replaceProposedOperations).toHaveBeenCalledTimes(1);
    const [, inputs] = replaceProposedOperations.mock.calls[0];
    expect(inputs).toHaveLength(3);
    expect(json.operations).toHaveLength(3);
  });

  // Scénario 2 : une machine à vendre ET une machine recherchée dans la
  // même conversation — jamais mélangées dans une seule proposition.
  it("machine à vendre + machine recherchée dans la même conversation : deux propositions séparées", async () => {
    getConversationById.mockResolvedValue(makeConversation());
    extractOperations.mockResolvedValue([
      { kind: "sell_machine", fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" }, missingFields: ["requestedTonnage"] },
      { kind: "buy_machine", fields: { ...emptyOperationFields(), machineType: "presse 500T" }, missingFields: [] },
    ]);

    await postRequest("conv-1");

    const [, inputs] = replaceProposedOperations.mock.calls[0];
    expect(inputs.map((i) => i.kind).sort()).toEqual(["buy_machine", "sell_machine"]);
    const sell = inputs.find((i) => i.kind === "sell_machine")!;
    const buy = inputs.find((i) => i.kind === "buy_machine")!;
    // Aucune caractéristique de l'une ne doit déborder dans l'autre.
    expect(sell.fields.machineType).toBe("");
    expect(buy.fields.brand).toBe("");
  });

  // Nouvelle catégorie immobilière : un terrain avec une machine dessus
  // donne deux opérations séparées, jamais mélangées (contrainte explicite
  // "ne pas mélanger les biens immobiliers avec les machines et les pièces").
  it("machine à vendre + terrain à vendre dans la même conversation : jamais mélangés", async () => {
    getConversationById.mockResolvedValue(makeConversation());
    extractOperations.mockResolvedValue([
      { kind: "sell_machine", fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" }, missingFields: [] },
      {
        kind: "real_estate",
        fields: { ...emptyOperationFields(), propertyKind: "terrain", activity: "vente", title: "Terrain avec hangar" },
        missingFields: [],
      },
    ]);

    await postRequest("conv-1");

    const [, inputs] = replaceProposedOperations.mock.calls[0];
    expect(inputs.map((i) => i.kind).sort()).toEqual(["real_estate", "sell_machine"]);
    const machine = inputs.find((i) => i.kind === "sell_machine")!;
    const realEstate = inputs.find((i) => i.kind === "real_estate")!;
    expect(machine.fields.propertyKind).toBe("");
    expect(realEstate.fields.brand).toBe("");
    expect(realEstate.fields.model).toBe("");
  });

  // Bug réel identifié lors de l'audit : une conversation à plusieurs
  // intentions envoyait le même pool de photos à CHAQUE opération, sans
  // distinction — l'admin ne pouvait pas savoir quelle photo appartenait à
  // quel produit. On vérifie ici qu'une photo clairement associée à un
  // produit (marque/référence mentionnée juste avant/après) n'est proposée
  // qu'à l'opération correspondante, jamais aux autres.
  it("associe chaque photo au bon produit plutôt que de proposer le même pool à toutes les opérations", async () => {
    getConversationById.mockResolvedValue(
      makeConversation({
        messages: [
          { id: "m1", role: "user", content: "Je vends une presse Haitian", createdAt: "2026-01-01T00:00:00.000Z" },
          {
            id: "m2",
            role: "user",
            content: "Voici la photo de la presse",
            mediaUrls: ["https://cdn/haitian.jpg"],
            createdAt: "2026-01-01T00:01:00.000Z",
          },
          { id: "m3", role: "assistant", content: "Merci, je transmets.", createdAt: "2026-01-01T00:02:00.000Z" },
          { id: "m4", role: "user", content: "Je cherche aussi une référence SSR-40LA", createdAt: "2026-01-01T00:03:00.000Z" },
          {
            id: "m5",
            role: "user",
            content: "Voici la photo de l'étiquette SSR-40LA",
            mediaUrls: ["https://cdn/ssr40la.jpg"],
            createdAt: "2026-01-01T00:04:00.000Z",
          },
        ],
      })
    );
    extractOperations.mockResolvedValue([
      { kind: "sell_machine", fields: { ...emptyOperationFields(), brand: "Haitian" }, missingFields: [] },
      { kind: "buy_part", fields: { ...emptyOperationFields(), partReference: "SSR-40LA" }, missingFields: [] },
    ]);

    await postRequest("conv-1");

    const [, inputs] = replaceProposedOperations.mock.calls[0];
    const machine = inputs.find((i) => i.kind === "sell_machine")!;
    const part = inputs.find((i) => i.kind === "buy_part")!;
    expect(machine.photos).toEqual(["https://cdn/haitian.jpg"]);
    expect(part.photos).toEqual(["https://cdn/ssr40la.jpg"]);
  });

  // Scénario 7 : conversation avec plusieurs photos — toutes les images
  // reçues (tous messages confondus) sont proposées comme candidates,
  // dédupliquées, pour chaque opération détectée, QUAND aucun terme
  // distinctif ne permet de trancher (comportement de repli, jamais une
  // photo perdue).
  it("agrège toutes les photos distinctes de la conversation comme candidates pour chaque opération quand aucun terme ne les distingue", async () => {
    getConversationById.mockResolvedValue(
      makeConversation({
        messages: [
          { id: "m1", role: "user", content: "Voici ma presse", mediaUrls: ["https://cdn/photo1.jpg"], createdAt: "2026-01-01T00:00:00.000Z" },
          { id: "m2", role: "assistant", content: "Merci", createdAt: "2026-01-01T00:01:00.000Z" },
          {
            id: "m3",
            role: "user",
            content: "Et une autre vue",
            mediaUrls: ["https://cdn/photo2.jpg", "https://cdn/photo1.jpg"],
            createdAt: "2026-01-01T00:02:00.000Z",
          },
        ],
      })
    );
    extractOperations.mockResolvedValue([
      { kind: "sell_machine", fields: { ...emptyOperationFields(), brand: "Haitian" }, missingFields: [] },
    ]);

    await postRequest("conv-1");

    const [, inputs] = replaceProposedOperations.mock.calls[0];
    expect(inputs[0].photos.sort()).toEqual(["https://cdn/photo1.jpg", "https://cdn/photo2.jpg"]);
  });

  it("503 si l'analyse IA échoue, sans rien proposer", async () => {
    getConversationById.mockResolvedValue(makeConversation());
    extractOperations.mockRejectedValue(new Error("anthropic down"));

    const res = await postRequest("conv-1");
    expect(res.status).toBe(503);
    expect(replaceProposedOperations).not.toHaveBeenCalled();
  });

  // Jamais masquer l'erreur réelle à l'admin (voir l'audit Preview) : le
  // détail technique part dans la réponse (sans secret), en plus des logs
  // serveur déjà couverts par le console.error ci-dessus.
  it("503 : transmet le détail technique de l'échec (sans jamais le masquer)", async () => {
    getConversationById.mockResolvedValue(makeConversation());
    extractOperations.mockRejectedValue(new Error("400 messages: roles must alternate between user and assistant"));

    const res = await postRequest("conv-1");
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.error).toBe("extraction_failed");
    expect(json.detail).toContain("roles must alternate");
  });

  it("transmet le résultat de détection de doublon pour chaque opération", async () => {
    getConversationById.mockResolvedValue(makeConversation());
    extractOperations.mockResolvedValue([
      { kind: "sell_machine", fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" }, missingFields: [] },
    ]);
    findPossibleDuplicate.mockResolvedValue({ collection: "machines", id: "m-existing", label: "Haitian MA1200 (pending)" });

    await postRequest("conv-1");

    const [, inputs] = replaceProposedOperations.mock.calls[0];
    expect(inputs[0].possibleDuplicate).toEqual({ collection: "machines", id: "m-existing", label: "Haitian MA1200 (pending)" });
  });
});
