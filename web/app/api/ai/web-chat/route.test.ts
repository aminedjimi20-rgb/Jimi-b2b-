import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Conversation } from "@/lib/types";

const { isRateLimited } = vi.hoisted(() => ({ isRateLimited: vi.fn(() => false) }));
vi.mock("@/lib/rateLimit", () => ({ isRateLimited }));

const { createWebConversation, getConversationById, saveConversation } = vi.hoisted(() => ({
  createWebConversation: vi.fn(),
  getConversationById: vi.fn(),
  saveConversation: vi.fn(async () => {}),
}));
vi.mock("@/lib/conversationsStore", () => ({ createWebConversation, getConversationById, saveConversation }));

const { runAgentTurn, shouldAiRespond } = vi.hoisted(() => ({
  runAgentTurn: vi.fn(),
  shouldAiRespond: vi.fn((c: Conversation) => c.status === "AI_ACTIVE"),
}));
vi.mock("@/lib/ai/agent", () => ({ runAgentTurn, shouldAiRespond }));

const { notifyAdminIfNeeded } = vi.hoisted(() => ({ notifyAdminIfNeeded: vi.fn(async () => {}) }));
vi.mock("@/lib/adminAlerts", () => ({ notifyAdminIfNeeded }));

const { POST, GET } = await import("@/app/api/ai/web-chat/route");

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "web-conv-1",
    channel: "web",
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

function postRequest(body: unknown): NextRequest {
  return new NextRequest("https://www.jimi-industrie.com/api/ai/web-chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  isRateLimited.mockReturnValue(false);
  createWebConversation.mockReset();
  getConversationById.mockReset();
  saveConversation.mockClear();
  runAgentTurn.mockReset();
  notifyAdminIfNeeded.mockClear();
});

describe("POST /api/ai/web-chat", () => {
  it("crée une nouvelle conversation web et retourne la réponse IA", async () => {
    const fresh = makeConversation();
    createWebConversation.mockResolvedValue(fresh);
    const updated = { ...fresh, messages: [{ id: "m1", role: "user", content: "Bonjour", createdAt: "x" }] };
    runAgentTurn.mockResolvedValue({ reply: "Bonjour, comment puis-je vous aider ?", conversation: updated });

    const res = await POST(postRequest({ message: "Bonjour" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.conversationId).toBe("web-conv-1");
    expect(json.reply).toBe("Bonjour, comment puis-je vous aider ?");
    expect(runAgentTurn).toHaveBeenCalledWith(
      expect.objectContaining({ userMessage: "Bonjour", channel: "web" })
    );
    expect(saveConversation).toHaveBeenCalledWith(updated);
    expect(notifyAdminIfNeeded).toHaveBeenCalledTimes(1);
  });

  it("ne renvoie jamais les champs internes (qualification/summary/score/category/customerPhone) au navigateur", async () => {
    const fresh = makeConversation();
    createWebConversation.mockResolvedValue(fresh);
    const updated = makeConversation({
      messages: [{ id: "m1", role: "user", content: "Bonjour", createdAt: "x" }],
      qualification: { machineType: "presse à injection" },
      summary: "Résumé interne réservé à l'équipe JIMI.",
      score: "HOT",
      category: "buy_machine",
      customerPhone: "213600000000",
      customerName: "Karim",
    });
    runAgentTurn.mockResolvedValue({ reply: "...", conversation: updated });

    const res = await POST(postRequest({ message: "Bonjour" }));
    const json = await res.json();

    expect(Object.keys(json.conversation).sort()).toEqual(["id", "messages", "status"]);
    expect(JSON.stringify(json)).not.toContain("HOT");
    expect(JSON.stringify(json)).not.toContain("Résumé interne");
    expect(JSON.stringify(json)).not.toContain("213600000000");
  });

  it("filtre les imageUrls : seules les URLs Cloudinary (res.cloudinary.com) sont transmises à l'IA", async () => {
    const fresh = makeConversation();
    createWebConversation.mockResolvedValue(fresh);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation: fresh });

    await POST(
      postRequest({
        message: "Voici une photo",
        imageUrls: [
          "https://res.cloudinary.com/demo/image/upload/photo.jpg",
          "https://evil.example.com/steal.jpg",
          "not-a-url",
        ],
      })
    );

    expect(runAgentTurn).toHaveBeenCalledWith(
      expect.objectContaining({ imageUrls: ["https://res.cloudinary.com/demo/image/upload/photo.jpg"] })
    );
  });

  it("reprend une conversation existante par conversationId plutôt que d'en créer une nouvelle", async () => {
    const existing = makeConversation({ id: "web-conv-2", messages: [{ id: "m0", role: "user", content: "hey", createdAt: "x" }] });
    getConversationById.mockResolvedValue(existing);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation: existing });

    await POST(postRequest({ conversationId: "web-conv-2", message: "Suite" }));

    expect(getConversationById).toHaveBeenCalledWith("web-conv-2");
    expect(createWebConversation).not.toHaveBeenCalled();
  });

  it("ignore un conversationId d'un autre canal (ne réutilise jamais une conversation WhatsApp)", async () => {
    getConversationById.mockResolvedValue(makeConversation({ channel: "whatsapp", id: "wa-1" }));
    const fresh = makeConversation({ id: "web-conv-3" });
    createWebConversation.mockResolvedValue(fresh);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation: fresh });

    await POST(postRequest({ conversationId: "wa-1", message: "Bonjour" }));

    expect(createWebConversation).toHaveBeenCalledTimes(1);
  });

  it("si le fournisseur IA échoue, répond 503 sans planter (le message client est déjà persisté par runAgentTurn)", async () => {
    const fresh = makeConversation();
    createWebConversation.mockResolvedValue(fresh);
    runAgentTurn.mockRejectedValue(new Error("401 authentication_error"));

    const res = await POST(postRequest({ message: "Bonjour" }));
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.error).toBe("ai_unavailable");
    expect(json.conversationId).toBe("web-conv-1");
    expect(saveConversation).not.toHaveBeenCalled();
  });

  it("ne rappelle pas l'IA si un admin a pris la main (HUMAN_ACTIVE)", async () => {
    const humanActive = makeConversation({ status: "HUMAN_ACTIVE" });
    getConversationById.mockResolvedValue(humanActive);

    const res = await POST(postRequest({ conversationId: humanActive.id, message: "Bonjour" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(runAgentTurn).not.toHaveBeenCalled();
    expect(json.conversation.status).toBe("HUMAN_ACTIVE");
  });

  it("rejette un message vide", async () => {
    const res = await POST(postRequest({ message: "   " }));
    expect(res.status).toBe(400);
  });

  it("applique la limitation de débit par IP", async () => {
    isRateLimited.mockReturnValue(true);
    const res = await POST(postRequest({ message: "Bonjour" }));
    expect(res.status).toBe(429);
    expect(createWebConversation).not.toHaveBeenCalled();
  });
});

describe("GET /api/ai/web-chat", () => {
  it("retourne la conversation web existante par id", async () => {
    const existing = makeConversation({ id: "web-conv-4" });
    getConversationById.mockResolvedValue(existing);

    const res = await GET(
      new NextRequest("https://www.jimi-industrie.com/api/ai/web-chat?conversationId=web-conv-4")
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.conversation.id).toBe("web-conv-4");
  });

  it("ne renvoie jamais les champs internes via GET non plus", async () => {
    getConversationById.mockResolvedValue(
      makeConversation({ id: "web-conv-5", score: "HOT", summary: "interne", customerPhone: "213600000001" })
    );

    const res = await GET(
      new NextRequest("https://www.jimi-industrie.com/api/ai/web-chat?conversationId=web-conv-5")
    );
    const json = await res.json();

    expect(Object.keys(json.conversation).sort()).toEqual(["id", "messages", "status"]);
  });

  it("retourne 404 pour une conversation d'un autre canal (ne doit jamais exposer un fil WhatsApp)", async () => {
    getConversationById.mockResolvedValue(makeConversation({ channel: "whatsapp" }));

    const res = await GET(new NextRequest("https://www.jimi-industrie.com/api/ai/web-chat?conversationId=wa-1"));
    expect(res.status).toBe(404);
  });

  it("retourne 400 sans conversationId", async () => {
    const res = await GET(new NextRequest("https://www.jimi-industrie.com/api/ai/web-chat"));
    expect(res.status).toBe(400);
  });
});
