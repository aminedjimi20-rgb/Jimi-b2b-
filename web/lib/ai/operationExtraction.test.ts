import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ConversationMessage, QualificationData } from "@/lib/types";
import type { ExtractedOperation } from "@/lib/ai/operationExtraction";

const { parse } = vi.hoisted(() => ({ parse: vi.fn() }));
const { getAnthropicClient } = vi.hoisted(() => ({
  getAnthropicClient: vi.fn(() => ({ messages: { parse } })),
}));
vi.mock("@/lib/ai/anthropicClient", () => ({ getAnthropicClient }));

const { extractOperations, assignPhotosToOperations } = await import("@/lib/ai/operationExtraction");

function emptyQualification(): QualificationData {
  return {};
}

function msg(overrides: Partial<ConversationMessage> & { id: string }): ConversationMessage {
  return { role: "user", content: "", createdAt: "2026-01-01T00:00:00.000Z", ...overrides };
}

const oneExchange: ConversationMessage[] = [
  msg({ id: "m1", role: "user", content: "Bonjour, je vends une presse" }),
  msg({ id: "m2", role: "assistant", content: "Quelle marque ?" }),
];

beforeEach(() => {
  parse.mockReset();
  getAnthropicClient.mockClear();
});

describe("extractOperations", () => {
  it("transmet toutes les opérations détectées par l'IA, telles que reçues", async () => {
    const operations = [
      { kind: "sell_machine", fields: { brand: "Haitian" }, missingFields: [] },
      { kind: "buy_part", fields: { partReference: "SSR-40LA" }, missingFields: [] },
    ];
    parse.mockResolvedValue({ parsed_output: { operations } });

    const result = await extractOperations({ messages: oneExchange, summary: null, qualification: emptyQualification() });

    expect(result).toEqual(operations);
  });

  it("lève une erreur explicite si parsed_output est vide (plutôt que de renvoyer des données partielles)", async () => {
    parse.mockResolvedValue({ parsed_output: null });

    await expect(
      extractOperations({ messages: oneExchange, summary: null, qualification: emptyQualification() })
    ).rejects.toThrow(/parsed_output vide/);
  });

  it("lève une erreur explicite plutôt que d'appeler l'IA quand la conversation n'a aucun message", async () => {
    await expect(
      extractOperations({ messages: [], summary: null, qualification: emptyQualification() })
    ).rejects.toThrow(/aucun message/);
    expect(parse).not.toHaveBeenCalled();
  });

  it("inclut les informations déjà qualifiées en direct dans le prompt, sans les inventer", async () => {
    parse.mockResolvedValue({ parsed_output: { operations: [] } });

    await extractOperations({
      messages: oneExchange,
      summary: "Le client cherche une pièce.",
      qualification: { partReference: "SSR-40LA", urgent: true },
    });

    const call = parse.mock.calls[0][0] as { system: { text: string }[] };
    const systemPrompt = call.system[0].text;
    expect(systemPrompt).toContain("SSR-40LA");
    expect(systemPrompt).toContain("Le client cherche une pièce.");
  });

  it("transmet tout l'historique de la conversation (pas seulement le dernier message) au fournisseur IA", async () => {
    parse.mockResolvedValue({ parsed_output: { operations: [] } });
    const messages: ConversationMessage[] = [
      msg({ id: "m1", content: "Bonjour, je vends une presse" }),
      msg({ id: "m2", role: "assistant", content: "Quelle marque ?" }),
      msg({ id: "m3", content: "Haitian, avec une photo", mediaUrls: ["https://cdn/photo.jpg"] }),
    ];

    await extractOperations({ messages, summary: null, qualification: emptyQualification() });

    const call = parse.mock.calls[0][0] as { messages: { role: string; content: unknown }[] };
    expect(call.messages).toHaveLength(3);
    // Le dernier tour contient l'image jointe (vision), pas seulement le texte.
    const lastTurn = call.messages[2];
    expect(JSON.stringify(lastTurn.content)).toContain("https://cdn/photo.jpg");
  });

  it("n'invente rien dans le prompt quand aucune information n'est encore connue (pas de section vide trompeuse)", async () => {
    parse.mockResolvedValue({ parsed_output: { operations: [] } });

    await extractOperations({ messages: oneExchange, summary: null, qualification: emptyQualification() });

    const call = parse.mock.calls[0][0] as { system: { text: string }[] };
    expect(call.system[0].text).not.toContain("INFORMATIONS DÉJÀ EXTRAITES");
    expect(call.system[0].text).not.toContain("RÉSUMÉ INTERNE DÉJÀ DISPONIBLE");
  });

  // Bug réel identifié lors de l'audit Preview : une conversation qui
  // bascule en prise en main humaine (voir shouldAiRespond, lib/ai/agent.ts)
  // continue d'enregistrer chaque nouveau message client sans réponse IA
  // entre eux — rejouer cet historique brut viole l'alternance stricte
  // user/assistant exigée par l'API Anthropic et faisait échouer "Échec de
  // l'analyse de la conversation" pour toute conversation HOT courante.
  describe("conversation avec prise en main humaine (plusieurs messages client consécutifs sans réponse IA)", () => {
    it("fusionne les messages client consécutifs en un seul tour, sans perdre de texte", async () => {
      parse.mockResolvedValue({ parsed_output: { operations: [] } });
      const messages: ConversationMessage[] = [
        msg({ id: "m1", content: "Bonjour, je cherche une presse 160T" }),
        msg({ id: "m2", role: "assistant", content: "Je transmets à un humain." }),
        // Le client continue d'écrire après l'escalade : aucune réponse IA
        // entre ces 3 messages (statut HUMAN_REQUIRED/HUMAN_ACTIVE).
        msg({ id: "m3", content: "En fait il m'en faut 2" }),
        msg({ id: "m4", content: "Budget max 5 000 000 DA" }),
        msg({ id: "m5", content: "Voici une photo", mediaUrls: ["https://cdn/photo1.jpg"] }),
      ];

      await extractOperations({ messages, summary: null, qualification: emptyQualification() });

      const call = parse.mock.calls[0][0] as { messages: { role: string; content: unknown }[] };
      // 2 tours seulement : "user" (fusion m1) puis "assistant" (m2) puis
      // "user" (fusion m3+m4+m5) — jamais 2 tours "user" consécutifs.
      expect(call.messages).toHaveLength(3);
      expect(call.messages[0].role).toBe("user");
      expect(call.messages[1].role).toBe("assistant");
      expect(call.messages[2].role).toBe("user");
      const mergedContent = JSON.stringify(call.messages[2].content);
      expect(mergedContent).toContain("il m'en faut 2");
      expect(mergedContent).toContain("5 000 000 DA");
      expect(mergedContent).toContain("https://cdn/photo1.jpg");
    });

    it("fusionne aussi plusieurs tours IA consécutifs (cas symétrique), alternance toujours respectée", async () => {
      parse.mockResolvedValue({ parsed_output: { operations: [] } });
      const messages: ConversationMessage[] = [
        msg({ id: "m1", content: "Bonjour" }),
        msg({ id: "m2", role: "assistant", content: "Bonjour !" }),
        msg({ id: "m3", role: "assistant", content: "Comment puis-je vous aider ?" }),
        msg({ id: "m4", content: "Je cherche une pièce SSR-40LA" }),
      ];

      await extractOperations({ messages, summary: null, qualification: emptyQualification() });

      const call = parse.mock.calls[0][0] as { messages: { role: string }[] };
      expect(call.messages).toHaveLength(3);
      expect(call.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    });

    it("l'extraction réussit malgré la prise en main humaine (ne renvoie plus l'erreur 400 d'alternance)", async () => {
      const operations = [{ kind: "buy_machine", fields: { machineType: "presse 160T" }, missingFields: [] }];
      parse.mockResolvedValue({ parsed_output: { operations } });
      const messages: ConversationMessage[] = [
        msg({ id: "m1", content: "Je cherche une presse 160T" }),
        msg({ id: "m2", role: "assistant", content: "Un conseiller va vous répondre." }),
        msg({ id: "m3", content: "Merci, j'attends" }),
        msg({ id: "m4", content: "Toujours là ?" }),
      ];

      const result = await extractOperations({ messages, summary: null, qualification: emptyQualification() });

      expect(result).toEqual(operations);
    });
  });

  // Bug réel identifié en production après le déploiement du commit 16c116d :
  // "This model does not support assistant message prefill. The
  // conversation must end with a user message." — se produit quand le
  // dernier message de la conversation est une réponse (IA ou admin) sans
  // nouveau message client depuis (ex. l'admin lance l'analyse juste après
  // avoir répondu manuellement, ou l'IA a eu le dernier mot).
  describe("conversation se terminant par un tour (ending in user / ending in assistant)", () => {
    it("conversation terminant par un message user : aucun tour ajouté, dernier tour inchangé", async () => {
      parse.mockResolvedValue({ parsed_output: { operations: [] } });
      const messages: ConversationMessage[] = [
        msg({ id: "m1", content: "Bonjour, je vends une presse" }),
        msg({ id: "m2", role: "assistant", content: "Quelle marque ?" }),
        msg({ id: "m3", content: "Haitian" }),
      ];

      await extractOperations({ messages, summary: null, qualification: emptyQualification() });

      const call = parse.mock.calls[0][0] as { messages: { role: string; content: unknown }[] };
      expect(call.messages).toHaveLength(3);
      expect(call.messages[call.messages.length - 1].role).toBe("user");
      expect(JSON.stringify(call.messages[2].content)).toContain("Haitian");
    });

    it("conversation terminant par un message assistant : ajoute un dernier tour user neutre sans perdre le message assistant", async () => {
      parse.mockResolvedValue({ parsed_output: { operations: [] } });
      const messages: ConversationMessage[] = [
        msg({ id: "m1", content: "Bonjour, je vends une presse Haitian" }),
        msg({ id: "m2", role: "assistant", content: "Un conseiller va vous répondre sous peu." }),
      ];

      await extractOperations({ messages, summary: null, qualification: emptyQualification() });

      const call = parse.mock.calls[0][0] as { messages: { role: string; content: unknown }[] };
      // Le tour assistant d'origine est conservé (pas tronqué), suivi d'un
      // dernier tour "user" ajouté pour satisfaire l'API.
      expect(call.messages).toHaveLength(3);
      expect(call.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
      expect(JSON.stringify(call.messages[1].content)).toContain("Un conseiller va vous répondre sous peu.");
    });

    it("conversation terminant par plusieurs tours assistant consécutifs : fusion puis un seul tour user final ajouté", async () => {
      parse.mockResolvedValue({ parsed_output: { operations: [] } });
      const messages: ConversationMessage[] = [
        msg({ id: "m1", content: "Je cherche une pièce SSR-40LA" }),
        msg({ id: "m2", role: "assistant", content: "Je vérifie le stock." }),
        msg({ id: "m3", role: "assistant", content: "Un conseiller va vous répondre." }),
      ];

      await extractOperations({ messages, summary: null, qualification: emptyQualification() });

      const call = parse.mock.calls[0][0] as { messages: { role: string; content: unknown }[] };
      expect(call.messages).toHaveLength(3);
      expect(call.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
      const mergedAssistant = JSON.stringify(call.messages[1].content);
      expect(mergedAssistant).toContain("Je vérifie le stock.");
      expect(mergedAssistant).toContain("Un conseiller va vous répondre.");
    });

    it("conversation vide : lève une erreur explicite sans appeler l'IA", async () => {
      await expect(
        extractOperations({ messages: [], summary: null, qualification: emptyQualification() })
      ).rejects.toThrow(/aucun message/);
      expect(parse).not.toHaveBeenCalled();
    });

    it("historique incomplet (uniquement des messages assistant, jamais de message client) : lève la même erreur explicite plutôt que d'envoyer un appel invalide", async () => {
      const messages: ConversationMessage[] = [
        msg({ id: "m1", role: "assistant", content: "Bonjour, comment puis-je vous aider ?" }),
      ];

      await expect(
        extractOperations({ messages, summary: null, qualification: emptyQualification() })
      ).rejects.toThrow(/aucun message/);
      expect(parse).not.toHaveBeenCalled();
    });
  });
});

function emptyFields(): ExtractedOperation["fields"] {
  return {
    brand: "",
    model: "",
    partReference: "",
    machineType: "",
    requestedTonnage: "",
    detectedTonnageFromPhoto: "",
    condition: "non precise",
    location: "",
    quantity: "",
    price: "",
    description: "",
    issueDescription: "",
    title: "",
    propertyKind: "",
    surface: "",
    activity: "non precise",
  };
}

function op(
  overrides: Partial<Omit<ExtractedOperation, "fields">> & { fields?: Partial<ExtractedOperation["fields"]> } = {}
): ExtractedOperation {
  return {
    kind: "sell_machine",
    missingFields: [],
    ...overrides,
    fields: { ...emptyFields(), ...overrides.fields },
  };
}

describe("assignPhotosToOperations", () => {
  it("renvoie un tableau vide par opération quand la conversation n'a aucune photo", () => {
    const messages: ConversationMessage[] = [msg({ id: "m1", content: "Bonjour" })];
    const result = assignPhotosToOperations(messages, [op()]);
    expect(result).toEqual([[]]);
  });

  // Bug corrigé : auparavant, toutes les opérations recevaient le même
  // pool complet de photos de la conversation, quel que soit le produit.
  it("associe une photo à l'opération dont un terme distinctif apparaît dans les messages voisins", () => {
    const messages: ConversationMessage[] = [
      msg({ id: "m1", content: "Je vends une presse Haitian" }),
      msg({ id: "m2", content: "Photo", mediaUrls: ["https://cdn/haitian.jpg"] }),
      msg({ id: "m3", content: "Je cherche aussi une pièce réf SSR-40LA" }),
      msg({ id: "m4", content: "Photo", mediaUrls: ["https://cdn/ssr40la.jpg"] }),
    ];
    const items = [op({ kind: "sell_machine", fields: { brand: "Haitian" } }), op({ kind: "buy_part", fields: { partReference: "SSR-40LA" } })];

    const [machinePhotos, partPhotos] = assignPhotosToOperations(messages, items);
    expect(machinePhotos).toEqual(["https://cdn/haitian.jpg"]);
    expect(partPhotos).toEqual(["https://cdn/ssr40la.jpg"]);
  });

  it("propose une photo à toutes les opérations si aucun terme distinctif ne permet de trancher", () => {
    const messages: ConversationMessage[] = [msg({ id: "m1", content: "Voici une photo", mediaUrls: ["https://cdn/x.jpg"] })];
    const items = [op({ kind: "sell_machine", fields: { brand: "Haitian" } }), op({ kind: "buy_part", fields: { partReference: "SSR-40LA" } })];

    const [machinePhotos, partPhotos] = assignPhotosToOperations(messages, items);
    expect(machinePhotos).toEqual(["https://cdn/x.jpg"]);
    expect(partPhotos).toEqual(["https://cdn/x.jpg"]);
  });

  it("une photo peut être associée à plusieurs opérations si les deux termes apparaissent dans la fenêtre", () => {
    const messages: ConversationMessage[] = [
      msg({ id: "m1", content: "Presse Haitian et pièce SSR-40LA" }),
      msg({ id: "m2", content: "Photo", mediaUrls: ["https://cdn/both.jpg"] }),
    ];
    const items = [op({ kind: "sell_machine", fields: { brand: "Haitian" } }), op({ kind: "buy_part", fields: { partReference: "SSR-40LA" } })];

    const [machinePhotos, partPhotos] = assignPhotosToOperations(messages, items);
    expect(machinePhotos).toEqual(["https://cdn/both.jpg"]);
    expect(partPhotos).toEqual(["https://cdn/both.jpg"]);
  });

  it("dédoublonne les photos répétées dans plusieurs messages pour la même opération", () => {
    const messages: ConversationMessage[] = [
      msg({ id: "m1", content: "Presse Haitian" }),
      msg({ id: "m2", content: "Photo", mediaUrls: ["https://cdn/haitian.jpg"] }),
      msg({ id: "m3", content: "Encore Haitian", mediaUrls: ["https://cdn/haitian.jpg"] }),
    ];
    const [machinePhotos] = assignPhotosToOperations(messages, [op({ fields: { brand: "Haitian" } })]);
    expect(machinePhotos).toEqual(["https://cdn/haitian.jpg"]);
  });
});
