import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHmac } from "crypto";
import { NextRequest } from "next/server";
import type { Conversation } from "@/lib/types";

const APP_SECRET = "test-app-secret";

const { isWhatsAppWebhookConfigured, getWhatsAppVerifyToken, getWhatsAppAppSecret, sendWhatsAppTextMessage, downloadWhatsAppMedia } =
  vi.hoisted(() => ({
    isWhatsAppWebhookConfigured: vi.fn(() => true),
    getWhatsAppVerifyToken: vi.fn(() => "verify-token"),
    getWhatsAppAppSecret: vi.fn(() => "test-app-secret"),
    sendWhatsAppTextMessage: vi.fn<(to: string, body: string) => Promise<string>>().mockResolvedValue("wamid.TEST"),
    downloadWhatsAppMedia: vi
      .fn<(id: string) => Promise<{ buffer: Buffer; mimeType: string }>>()
      .mockResolvedValue({ buffer: Buffer.from("x"), mimeType: "image/jpeg" }),
  }));
vi.mock("@/lib/whatsapp", () => ({
  isWhatsAppWebhookConfigured,
  getWhatsAppVerifyToken,
  getWhatsAppAppSecret,
  sendWhatsAppTextMessage,
  downloadWhatsAppMedia,
}));

const { uploadBufferToCloudinary } = vi.hoisted(() => ({
  uploadBufferToCloudinary: vi
    .fn<(buffer: Buffer, mimeType: string, folder: string) => Promise<string>>()
    .mockResolvedValue("https://res.cloudinary.com/demo/image/upload/x.jpg"),
}));
vi.mock("@/lib/cloudinaryServerUpload", () => ({ uploadBufferToCloudinary }));

const { getOrCreateConversationByPhone, appendMessage, saveConversation } = vi.hoisted(() => ({
  getOrCreateConversationByPhone: vi.fn(),
  appendMessage: vi.fn(),
  saveConversation: vi.fn(async () => {}),
}));
vi.mock("@/lib/conversationsStore", () => ({ getOrCreateConversationByPhone, appendMessage, saveConversation }));

const { runAgentTurn, shouldAiRespond } = vi.hoisted(() => ({
  runAgentTurn: vi.fn(),
  shouldAiRespond: vi.fn((c: Conversation) => c.status === "AI_ACTIVE"),
}));
vi.mock("@/lib/ai/agent", () => ({ runAgentTurn, shouldAiRespond }));

const { notifyAdminIfNeeded } = vi.hoisted(() => ({
  notifyAdminIfNeeded: vi.fn<(params: { isNewConversation: boolean }) => Promise<void>>(async () => {}),
}));
vi.mock("@/lib/adminAlerts", () => ({ notifyAdminIfNeeded }));

const { consumeHandoffToken } = vi.hoisted(() => ({
  consumeHandoffToken: vi.fn<(token: string) => Promise<unknown>>(),
}));
vi.mock("@/lib/handoffTokens", async () => {
  const actual = await vi.importActual<typeof import("@/lib/handoffTokens")>("@/lib/handoffTokens");
  return { HANDOFF_REF_PATTERN: actual.HANDOFF_REF_PATTERN, consumeHandoffToken };
});

const { wasAlreadyProcessed, markProcessed } = vi.hoisted(() => ({
  wasAlreadyProcessed: vi.fn<(messageId: string) => Promise<boolean>>(),
  markProcessed: vi.fn<(messageId: string) => Promise<void>>(),
}));
vi.mock("@/lib/webhookDedup", () => ({ wasAlreadyProcessed, markProcessed }));

const { updateAdminAlertDeliveryStatus } = vi.hoisted(() => ({
  updateAdminAlertDeliveryStatus: vi
    .fn<
      (
        metaMessageId: string,
        status: "sent" | "delivered" | "read" | "failed",
        error?: { code?: number; message?: string }
      ) => Promise<boolean>
    >()
    .mockResolvedValue(true),
}));
vi.mock("@/lib/adminAlertLog", () => ({ updateAdminAlertDeliveryStatus }));

const { POST } = await import("@/app/api/whatsapp/webhook/route");

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "conv-1",
    channel: "whatsapp",
    customerPhone: "213600000000",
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

function signedRequest(body: unknown): NextRequest {
  const raw = JSON.stringify(body);
  const signature = "sha256=" + createHmac("sha256", APP_SECRET).update(raw, "utf-8").digest("hex");
  return new NextRequest("https://www.jimi-industrie.com/api/whatsapp/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": signature },
    body: raw,
  });
}

function textMessagePayload(text: string, opts: { id?: string; from?: string } = {}) {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ profile: { name: "Karim" } }],
              messages: [{ id: opts.id ?? "wamid.DEFAULT", from: opts.from ?? "213600000000", type: "text", text: { body: text } }],
            },
          },
        ],
      },
    ],
  };
}

beforeEach(() => {
  isWhatsAppWebhookConfigured.mockReturnValue(true);
  getOrCreateConversationByPhone.mockReset();
  appendMessage.mockReset();
  saveConversation.mockClear();
  runAgentTurn.mockReset();
  notifyAdminIfNeeded.mockClear();
  consumeHandoffToken.mockReset().mockResolvedValue(null);
  wasAlreadyProcessed.mockReset().mockResolvedValue(false);
  markProcessed.mockClear();
  sendWhatsAppTextMessage.mockClear();
  updateAdminAlertDeliveryStatus.mockClear();
});

function statusPayload(
  status: { id: string; status: "sent" | "delivered" | "read" | "failed"; errors?: { code?: number; message?: string }[] }
) {
  return {
    entry: [{ changes: [{ value: { statuses: [status] } }] }],
  };
}

describe("POST /api/whatsapp/webhook — idempotence (anti-doublon)", () => {
  it("ignore un message déjà traité (même wamid) sans rappeler l'IA ni notifier à nouveau", async () => {
    wasAlreadyProcessed.mockResolvedValue(true);

    const res = await POST(signedRequest(textMessagePayload("Bonjour", { id: "wamid.DUP" })));

    expect(res.status).toBe(200);
    expect(getOrCreateConversationByPhone).not.toHaveBeenCalled();
    expect(runAgentTurn).not.toHaveBeenCalled();
    expect(notifyAdminIfNeeded).not.toHaveBeenCalled();
  });

  it("marque le message comme traité après une réponse IA réussie", async () => {
    const conversation = makeConversation();
    getOrCreateConversationByPhone.mockResolvedValue(conversation);
    runAgentTurn.mockResolvedValue({ reply: "Bonjour !", conversation: { ...conversation, messages: [] } });

    await POST(signedRequest(textMessagePayload("Bonjour", { id: "wamid.NEW" })));

    expect(markProcessed).toHaveBeenCalledWith("wamid.NEW");
    expect(notifyAdminIfNeeded).toHaveBeenCalledTimes(1);
  });

  it("marque aussi le message comme traité quand l'IA ne répond pas (admin a pris la main)", async () => {
    const conversation = makeConversation({ status: "HUMAN_ACTIVE" });
    getOrCreateConversationByPhone.mockResolvedValue(conversation);
    appendMessage.mockResolvedValue(conversation);

    await POST(signedRequest(textMessagePayload("Bonjour", { id: "wamid.HUMAN" })));

    expect(runAgentTurn).not.toHaveBeenCalled();
    expect(markProcessed).toHaveBeenCalledWith("wamid.HUMAN");
    expect(notifyAdminIfNeeded).toHaveBeenCalledTimes(1);
  });

  // Régression rapportée à l'origine : un contact ("Ak atelier") dont le
  // numéro avait déjà une conversation enregistrée (messages.length > 0)
  // réécrit à l'admin — la conversation apparaît bien dans le dashboard,
  // mais aucune alerte "Nouvelle conversation" n'arrivait avec l'ancienne
  // logique. isNewConversation reste calculé correctement ici (false pour
  // un contact déjà connu, utilisé pour choisir le libellé de l'alerte) —
  // mais depuis la décision produit du 2026-12-11, cette valeur ne
  // conditionne plus l'envoi lui-même : notifyAdminIfNeeded (testé
  // séparément dans lib/adminAlerts.test.ts) alerte dans tous les cas.
  it("calcule isNewConversation=false pour un contact déjà connu (conversation existante)", async () => {
    const existing = makeConversation({
      customerName: "Ak atelier",
      messages: [{ id: "m0", role: "user", content: "Premier message d'il y a longtemps", createdAt: "2026-01-01T00:00:00.000Z" }],
    });
    getOrCreateConversationByPhone.mockResolvedValue(existing);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation: existing });

    await POST(signedRequest(textMessagePayload("Un nouveau message de test", { id: "wamid.RETURNING" })));

    expect(notifyAdminIfNeeded).toHaveBeenCalledTimes(1);
    const callArg = notifyAdminIfNeeded.mock.calls[0][0];
    expect(callArg.isNewConversation).toBe(false);
  });

  it("calcule isNewConversation=true pour un contact réellement nouveau (aucun message existant)", async () => {
    const fresh = makeConversation({ customerName: "Ak atelier", messages: [] });
    getOrCreateConversationByPhone.mockResolvedValue(fresh);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation: fresh });

    await POST(signedRequest(textMessagePayload("Bonjour", { id: "wamid.FRESH" })));

    expect(notifyAdminIfNeeded).toHaveBeenCalledTimes(1);
    const callArg = notifyAdminIfNeeded.mock.calls[0][0];
    expect(callArg.isNewConversation).toBe(true);
  });
});

describe("POST /api/whatsapp/webhook — handoff token (bouton JIMI AI du site)", () => {
  it("retire la référence du texte envoyé à l'IA et consomme le jeton", async () => {
    const conversation = makeConversation();
    getOrCreateConversationByPhone.mockResolvedValue(conversation);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation });

    await POST(
      signedRequest(textMessagePayload("Bonjour 👋 je souhaite être conseillé.\n\n[ref:abcdef0123]", { id: "wamid.REF" }))
    );

    expect(consumeHandoffToken).toHaveBeenCalledWith("abcdef0123");
    const callArg = runAgentTurn.mock.calls[0][0] as { userMessage: string };
    expect(callArg.userMessage).toBe("Bonjour 👋 je souhaite être conseillé.");
    expect(callArg.userMessage).not.toContain("[ref:");
  });

  it("transmet le contexte résolu à runAgentTurn (referrerContext)", async () => {
    const conversation = makeConversation();
    getOrCreateConversationByPhone.mockResolvedValue(conversation);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation });
    consumeHandoffToken.mockResolvedValue({ kind: "machine", slug: "haitian-ma1200-2019", label: "Haitian MA1200 (120T)" });

    await POST(signedRequest(textMessagePayload("Bonjour\n\n[ref:abcdef0123]", { id: "wamid.CTX" })));

    const callArg = runAgentTurn.mock.calls[0][0] as { referrerContext?: string | null };
    expect(callArg.referrerContext).toBe("Haitian MA1200 (120T)");
  });

  it("un jeton invalide/expiré/déjà consommé retombe sur une conversation normale (pas de contexte, pas d'erreur)", async () => {
    const conversation = makeConversation();
    getOrCreateConversationByPhone.mockResolvedValue(conversation);
    runAgentTurn.mockResolvedValue({ reply: "...", conversation });
    consumeHandoffToken.mockResolvedValue(null);

    const res = await POST(signedRequest(textMessagePayload("Bonjour\n\n[ref:0000000000]", { id: "wamid.BAD" })));

    expect(res.status).toBe(200);
    const callArg = runAgentTurn.mock.calls[0][0] as { referrerContext?: string | null };
    expect(callArg.referrerContext ?? null).toBeNull();
  });
});

describe("POST /api/whatsapp/webhook — accusés de livraison asynchrones (statuses)", () => {
  it("répercute un accusé 'delivered' sur l'entrée de journal correspondante (par wamid)", async () => {
    const res = await POST(signedRequest(statusPayload({ id: "wamid.ABC", status: "delivered" })));

    expect(res.status).toBe(200);
    expect(updateAdminAlertDeliveryStatus).toHaveBeenCalledWith("wamid.ABC", "delivered", undefined);
    // Un accusé de livraison n'est jamais un message entrant : aucun appel
    // au flux de conversation/IA ne doit en découler.
    expect(getOrCreateConversationByPhone).not.toHaveBeenCalled();
    expect(runAgentTurn).not.toHaveBeenCalled();
  });

  it("transmet le détail d'erreur Meta pour un accusé 'failed'", async () => {
    await POST(
      signedRequest(
        statusPayload({
          id: "wamid.FAILED",
          status: "failed",
          errors: [{ code: 131047, message: "Fenêtre de 24h fermée" }],
        })
      )
    );

    expect(updateAdminAlertDeliveryStatus).toHaveBeenCalledWith("wamid.FAILED", "failed", {
      code: 131047,
      message: "Fenêtre de 24h fermée",
    });
  });

  it("ignore un accusé de statut sans id exploitable", async () => {
    await POST(signedRequest(statusPayload({ id: "", status: "sent" })));
    expect(updateAdminAlertDeliveryStatus).not.toHaveBeenCalled();
  });
});

describe("POST /api/whatsapp/webhook — signature et configuration", () => {
  it("rejette une signature invalide", async () => {
    const raw = JSON.stringify(textMessagePayload("Bonjour"));
    const req = new NextRequest("https://www.jimi-industrie.com/api/whatsapp/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=0000" },
      body: raw,
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(getOrCreateConversationByPhone).not.toHaveBeenCalled();
  });

  it("renvoie 503 si WhatsApp n'est pas configuré", async () => {
    isWhatsAppWebhookConfigured.mockReturnValue(false);
    const res = await POST(signedRequest(textMessagePayload("Bonjour")));
    expect(res.status).toBe(503);
  });
});
