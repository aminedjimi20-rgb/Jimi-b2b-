import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Conversation } from "@/lib/types";
import type { AgentTurnOutput } from "@/lib/ai/schema";

const { saveConversation } = vi.hoisted(() => ({
  saveConversation: vi.fn<(conversation: Conversation) => Promise<void>>(),
}));
vi.mock("@/lib/conversationsStore", () => ({ saveConversation }));

const { buildKnowledgeBaseText } = vi.hoisted(() => ({
  buildKnowledgeBaseText: vi.fn(async () => "base de connaissances de test"),
}));
vi.mock("@/lib/ai/knowledgeBase", () => ({ buildKnowledgeBaseText }));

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
  },
  humanHandoffRequested: false,
  summary: "Le client cherche une machine d'injection.",
};

beforeEach(() => {
  saveConversation.mockClear();
  buildKnowledgeBaseText.mockClear();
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

  it("par défaut (pas de channel fourni, WhatsApp/testeur admin), le prompt système ne contient pas les liens du widget web", async () => {
    generateTurn.mockResolvedValue(successOutput);
    const conversation = makeConversation();

    await runAgentTurn({ conversation, userMessage: "Bonjour" });

    const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
    expect(systemPrompt).not.toContain("WIDGET DE CHAT DU SITE WEB");
    expect(systemPrompt).toContain("assistant commercial WhatsApp");
  });

  it("avec channel: \"web\", le prompt système ajoute les liens de navigation du site sans changer le reste", async () => {
    generateTurn.mockResolvedValue(successOutput);
    const conversation = makeConversation();

    await runAgentTurn({ conversation, userMessage: "Bonjour", channel: "web" });

    const { systemPrompt } = generateTurn.mock.calls[0][0] as { systemPrompt: string };
    expect(systemPrompt).toContain("WIDGET DE CHAT DU SITE WEB");
    expect(systemPrompt).toContain("/recherche");
    expect(systemPrompt).toContain("assistant commercial du site web");
  });
});
