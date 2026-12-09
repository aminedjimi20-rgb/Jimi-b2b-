import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Conversation } from "@/lib/types";
import type { AgentTurnOutput } from "@/lib/ai/schema";
import type { KnowledgeBase } from "@/lib/ai/knowledgeBase";

const { saveConversation } = vi.hoisted(() => ({
  saveConversation: vi.fn<(conversation: Conversation) => Promise<void>>(),
}));
vi.mock("@/lib/conversationsStore", () => ({ saveConversation }));

const { buildKnowledgeBase, formatPrice } = vi.hoisted(() => ({
  buildKnowledgeBase: vi.fn<() => Promise<KnowledgeBase>>(),
  formatPrice: (price: number | null, priceOnRequest: boolean) =>
    priceOnRequest || price == null ? "prix sur demande" : `${price.toLocaleString("fr-FR")} DA`,
}));
vi.mock("@/lib/ai/knowledgeBase", () => ({ buildKnowledgeBase, formatPrice }));

const { generateTurn } = vi.hoisted(() => ({
  generateTurn: vi.fn(),
}));
vi.mock("@/lib/ai/provider", () => ({
  getAiProvider: () => ({ generateTurn }),
}));

// Import après les mocks : runAgentTurn doit utiliser les modules simulés
// ci-dessus plutôt que les vraies implémentations (Firestore, Anthropic...).
const { runAgentTurn } = await import("@/lib/ai/agent");

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "conv-1",
    channel: "test",
    customerPhone: null,
    customerName: null,
    status: "AI_ACTIVE",
    language: null,
    category: null,
    score: "COLD",
    scoreReasons: [],
    qualification: {},
    summary: null,
    messages: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const successOutput: AgentTurnOutput = {
  reply: "Bonjour ! Quel type de machine recherchez-vous ?",
  language: "fr",
  category: "buy_machine",
  qualification: {
    machineType: "",
    productToManufacture: "",
    desiredCapacity: "",
    budget: "",
    condition: "non precise",
    partReference: "",
    partBrand: "",
    machineModel: "",
    quantity: "",
    issueDescription: "",
    location: "",
    timeline: "",
    phone: "",
    urgent: false,
    photosReceived: false,
    quoteRequested: false,
    requestedTonnage: "",
    detectedTonnageFromPhoto: "",
  },
  matchedProducts: [],
  humanHandoffRequested: false,
  summary: "Le client cherche une machine d'injection.",
};

beforeEach(() => {
  saveConversation.mockClear();
  buildKnowledgeBase.mockClear();
  buildKnowledgeBase.mockResolvedValue({ text: "base de connaissances de test", machines: [], parts: [] });
  generateTurn.mockReset();
});

describe("runAgentTurn", () => {
  it("persiste le message client avant d'appeler le fournisseur IA", async () => {
    generateTurn.mockResolvedValue(successOutput);
    const conversation = makeConversation();

    await runAgentTurn({ conversation, userMessage: "Bonjour" });

    // Le 1er appel de sauvegarde doit avoir eu lieu AVANT generateTurn et ne
    // contenir que le message client (pas encore la réponse IA).
    expect(saveConversation).toHaveBeenCalledTimes(1);
    const firstSaveArg = saveConversation.mock.calls[0][0] as Conversation;
    expect(firstSaveArg.messages).toHaveLength(1);
    expect(firstSaveArg.messages[0]).toMatchObject({ role: "user", content: "Bonjour" });

    const saveOrder = saveConversation.mock.invocationCallOrder[0];
    const generateOrder = generateTurn.mock.invocationCallOrder[0];
    expect(saveOrder).toBeLessThan(generateOrder);
  });

  it("en cas de succès, retourne la conversation avec le message client et la réponse IA, sans doublon", async () => {
    generateTurn.mockResolvedValue(successOutput);
    const conversation = makeConversation();

    const { reply, conversation: updated } = await runAgentTurn({ conversation, userMessage: "Bonjour" });

    expect(reply).toBe(successOutput.reply);
    expect(updated.messages).toHaveLength(2);
    expect(updated.messages[0]).toMatchObject({ role: "user", content: "Bonjour" });
    expect(updated.messages[1]).toMatchObject({ role: "assistant", content: successOutput.reply });
    expect(updated.language).toBe("fr");
    expect(updated.category).toBe("buy_machine");
    // Un seul enregistrement interne à runAgentTurn (celui du message
    // client) — la sauvegarde de l'état final est à la charge de l'appelant.
    expect(saveConversation).toHaveBeenCalledTimes(1);
  });

  it("si le fournisseur IA échoue (ex. 401), le message client reste persisté et l'erreur est propagée", async () => {
    const authError = new Error("401 authentication_error");
    generateTurn.mockRejectedValue(authError);
    const conversation = makeConversation();

    await expect(runAgentTurn({ conversation, userMessage: "Bonjour, je cherche une machine" })).rejects.toThrow(
      "401 authentication_error"
    );

    // Le message client a bien été sauvegardé une fois, avant l'échec.
    expect(saveConversation).toHaveBeenCalledTimes(1);
    const savedConversation = saveConversation.mock.calls[0][0] as Conversation;
    expect(savedConversation.messages).toHaveLength(1);
    expect(savedConversation.messages[0]).toMatchObject({
      role: "user",
      content: "Bonjour, je cherche une machine",
    });
  });

  it("n'enregistre jamais deux fois le même message client sur un échec IA répété", async () => {
    generateTurn.mockRejectedValue(new Error("timeout"));
    const conversation = makeConversation();

    await expect(runAgentTurn({ conversation, userMessage: "Salut" })).rejects.toThrow();

    // La conversation persistée ne contient qu'une seule occurrence du
    // message, avec un id unique généré une seule fois.
    const savedConversation = saveConversation.mock.calls[0][0] as Conversation;
    const userMessages = savedConversation.messages.filter((m) => m.content === "Salut");
    expect(userMessages).toHaveLength(1);
  });

  it("conserve la qualification déjà connue si l'IA ne la retourne pas à nouveau (fusion)", async () => {
    generateTurn.mockResolvedValue({
      ...successOutput,
      qualification: { ...successOutput.qualification, machineType: "" },
    });
    const conversation = makeConversation({ qualification: { machineType: "presse à injection" } });

    const { conversation: updated } = await runAgentTurn({ conversation, userMessage: "Et pour le prix ?" });

    expect(updated.qualification.machineType).toBe("presse à injection");
  });

  it("par défaut (pas de channel fourni, WhatsApp/testeur admin), les liens de navigation sont des URLs absolues", async () => {
    generateTurn.mockResolvedValue(successOutput);
    const conversation = makeConversation();

    await runAgentTurn({ conversation, userMessage: "Bonjour" });

    const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
    expect(systemPrompt).toContain("assistant commercial WhatsApp");
    expect(systemPrompt).toContain("https://www.jimi-industrie.com/recherche");
    expect(systemPrompt).not.toContain("[/recherche](/recherche)");
  });

  it("avec channel: \"web\", les liens de navigation sont en markdown relatif, sans changer le reste du prompt", async () => {
    generateTurn.mockResolvedValue(successOutput);
    const conversation = makeConversation();

    await runAgentTurn({ conversation, userMessage: "Bonjour", channel: "web" });

    const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
    expect(systemPrompt).toContain("assistant commercial du site web");
    expect(systemPrompt).toContain("[/recherche](/recherche)");
    expect(systemPrompt).not.toContain("https://www.jimi-industrie.com/recherche");
  });

  describe("matchedProducts -> bloc produit réel (vision / catalogue)", () => {
    const machine = {
      id: "m1",
      slug: "haitian-ma1200-2019",
      brand: "Haitian",
      model: "MA1200",
      year: 2019,
      tonnage: 120,
      drive: "hydraulique",
      category: "injection",
      condition: "occasion",
      status: "published",
      featured: false,
      wilaya: "Alger",
      price: 2500000,
      priceOnRequest: false,
      photos: ["https://res.cloudinary.com/demo/image/upload/machine.jpg"],
      specs: {},
      description: "",
      worksPerformed: [],
      defects: [],
      accessories: [],
      isDemo: false,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    it("ajoute le vrai prix/photo/lien quand l'IA cite un slug réellement présent au catalogue", async () => {
      buildKnowledgeBase.mockResolvedValueOnce({ text: "kb", machines: [machine], parts: [] });
      generateTurn.mockResolvedValue({
        ...successOutput,
        matchedProducts: [{ kind: "machine", slug: "haitian-ma1200-2019", category: "" }],
      });
      const conversation = makeConversation();

      const { reply } = await runAgentTurn({ conversation, userMessage: "Voici une photo", channel: "web" });

      // toLocaleString("fr-FR") sépare les milliers par une espace fine
      // insécable (U+202F), pas une espace normale — on la reconstruit au
      // lieu de la recopier à la main pour éviter un faux négatif.
      expect(reply).toContain(`${(2500000).toLocaleString("fr-FR")} DA`);
      expect(reply).toContain("https://res.cloudinary.com/demo/image/upload/machine.jpg");
      expect(reply).toContain("[Voir la fiche](/machines/haitian-ma1200-2019)");
    });

    it("ignore silencieusement un slug halluciné (absent du catalogue revérifié)", async () => {
      buildKnowledgeBase.mockResolvedValueOnce({ text: "kb", machines: [machine], parts: [] });
      generateTurn.mockResolvedValue({
        ...successOutput,
        matchedProducts: [{ kind: "machine", slug: "slug-invente-par-le-modele", category: "" }],
      });
      const conversation = makeConversation();

      const { reply } = await runAgentTurn({ conversation, userMessage: "Voici une photo", channel: "web" });

      expect(reply).toBe(successOutput.reply);
      expect(reply).not.toContain("DA");
    });

    it("utilise une URL absolue pour le lien de fiche sur WhatsApp", async () => {
      buildKnowledgeBase.mockResolvedValueOnce({ text: "kb", machines: [machine], parts: [] });
      generateTurn.mockResolvedValue({
        ...successOutput,
        matchedProducts: [{ kind: "machine", slug: "haitian-ma1200-2019", category: "" }],
      });
      const conversation = makeConversation();

      const { reply } = await runAgentTurn({ conversation, userMessage: "Voici une photo" });

      expect(reply).toContain("https://www.jimi-industrie.com/machines/haitian-ma1200-2019");
    });
  });

  describe("contexte de provenance (handoff site -> WhatsApp)", () => {
    it("injecte le contexte de provenance dans le prompt système quand il est fourni", async () => {
      generateTurn.mockResolvedValue(successOutput);
      const conversation = makeConversation();

      await runAgentTurn({
        conversation,
        userMessage: "Bonjour",
        referrerContext: "Haitian MA1200 (120T)",
      });

      const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
      expect(systemPrompt).toContain("CONTEXTE DE PROVENANCE");
      expect(systemPrompt).toContain("Haitian MA1200 (120T)");
    });

    it("n'ajoute aucune section de contexte de provenance quand il n'y en a pas (comportement par défaut)", async () => {
      generateTurn.mockResolvedValue(successOutput);
      const conversation = makeConversation();

      await runAgentTurn({ conversation, userMessage: "Bonjour" });

      const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
      expect(systemPrompt).not.toContain("CONTEXTE DE PROVENANCE");
    });
  });

  describe("incohérence spécification déclarée vs photo (ex. 160T demandé, photo montre 250T)", () => {
    it("le prompt système interdit d'écraser la capacité déclarée par une valeur lue sur une photo", async () => {
      generateTurn.mockResolvedValue(successOutput);
      const conversation = makeConversation();

      await runAgentTurn({ conversation, userMessage: "Je cherche une 160T" });

      const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
      expect(systemPrompt).toContain("INCOHÉRENCE SPÉCIFICATION");
      expect(systemPrompt).toContain("requestedTonnage");
      expect(systemPrompt).toContain("detectedTonnageFromPhoto");
    });

    it("conserve requestedTonnage déjà connu même si l'IA renvoie un detectedTonnageFromPhoto différent", async () => {
      generateTurn.mockResolvedValue({
        ...successOutput,
        qualification: { ...successOutput.qualification, detectedTonnageFromPhoto: "250T" },
      });
      const conversation = makeConversation({ qualification: { requestedTonnage: "160T" } });

      const { conversation: updated } = await runAgentTurn({ conversation, userMessage: "Voici la photo" });

      expect(updated.qualification.requestedTonnage).toBe("160T");
      expect(updated.qualification.detectedTonnageFromPhoto).toBe("250T");
    });
  });
});
