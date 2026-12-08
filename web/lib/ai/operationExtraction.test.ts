import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ConversationMessage, QualificationData } from "@/lib/types";

const { parse } = vi.hoisted(() => ({ parse: vi.fn() }));
const { getAnthropicClient } = vi.hoisted(() => ({
  getAnthropicClient: vi.fn(() => ({ messages: { parse } })),
}));
vi.mock("@/lib/ai/anthropicClient", () => ({ getAnthropicClient }));

const { extractOperations } = await import("@/lib/ai/operationExtraction");

function emptyQualification(): QualificationData {
  return {};
}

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

    const result = await extractOperations({ messages: [], summary: null, qualification: emptyQualification() });

    expect(result).toEqual(operations);
  });

  it("lève une erreur explicite si parsed_output est vide (plutôt que de renvoyer des données partielles)", async () => {
    parse.mockResolvedValue({ parsed_output: null });

    await expect(
      extractOperations({ messages: [], summary: null, qualification: emptyQualification() })
    ).rejects.toThrow(/parsed_output vide/);
  });

  it("inclut les informations déjà qualifiées en direct dans le prompt, sans les inventer", async () => {
    parse.mockResolvedValue({ parsed_output: { operations: [] } });

    await extractOperations({
      messages: [],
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
      { id: "m1", role: "user", content: "Bonjour, je vends une presse", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "m2", role: "assistant", content: "Quelle marque ?", createdAt: "2026-01-01T00:01:00.000Z" },
      {
        id: "m3",
        role: "user",
        content: "Haitian, avec une photo",
        mediaUrls: ["https://cdn/photo.jpg"],
        createdAt: "2026-01-01T00:02:00.000Z",
      },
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

    await extractOperations({ messages: [], summary: null, qualification: emptyQualification() });

    const call = parse.mock.calls[0][0] as { system: { text: string }[] };
    expect(call.system[0].text).not.toContain("INFORMATIONS DÉJÀ EXTRAITES");
    expect(call.system[0].text).not.toContain("RÉSUMÉ INTERNE DÉJÀ DISPONIBLE");
  });
});
