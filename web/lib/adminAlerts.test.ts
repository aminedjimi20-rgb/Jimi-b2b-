import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Conversation, QualificationData } from "@/lib/types";

const { sendWhatsAppTextMessage } = vi.hoisted(() => ({
  sendWhatsAppTextMessage: vi.fn<(to: string, body: string) => Promise<string>>(),
}));
vi.mock("@/lib/whatsapp", () => ({ sendWhatsAppTextMessage }));

const { recordAdminAlertAttempt } = vi.hoisted(() => ({
  recordAdminAlertAttempt: vi.fn(async () => {}),
}));
vi.mock("@/lib/adminAlertLog", () => ({ recordAdminAlertAttempt }));

const { notifyAdminIfNeeded, buildAdminDeepLink } = await import("@/lib/adminAlerts");

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "conv-1",
    channel: "whatsapp",
    customerPhone: "213600000000",
    customerName: "Karim",
    status: "AI_ACTIVE",
    language: "fr",
    category: "buy_machine",
    score: "COLD",
    scoreReasons: [],
    qualification: {},
    summary: null,
    messages: [{ id: "m1", role: "user", content: "Bonjour", createdAt: "2026-01-01T00:00:00.000Z" }],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const EMPTY_QUALIFICATION: QualificationData = {};

const ORIGINAL_ADMIN_PHONE = process.env.ADMIN_ALERT_PHONE;

beforeEach(() => {
  sendWhatsAppTextMessage.mockReset().mockResolvedValue("wamid.DEFAULT");
  recordAdminAlertAttempt.mockClear();
  process.env.ADMIN_ALERT_PHONE = "213654486224";
});

afterEach(() => {
  process.env.ADMIN_ALERT_PHONE = ORIGINAL_ADMIN_PHONE;
});

describe("buildAdminDeepLink", () => {
  it("construit un lien absolu avec le tab et l'id", () => {
    const link = buildAdminDeepLink("conversations", "conv-1");
    expect(link).toMatch(/^https:\/\//);
    expect(link).toContain("/admin/dashboard?");
    expect(link).toContain("tab=conversations");
    expect(link).toContain("id=conv-1");
  });

  it("omet le paramètre id quand aucun id n'est fourni", () => {
    const link = buildAdminDeepLink("leads");
    expect(link).toContain("tab=leads");
    expect(link).not.toContain("id=");
  });
});

describe("notifyAdminIfNeeded", () => {
  it("ne fait rien si ADMIN_ALERT_PHONE n'est pas configuré", async () => {
    delete process.env.ADMIN_ALERT_PHONE;
    const conversation = makeConversation();

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: true,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
  });

  it("alerte sur une nouvelle conversation, avec un lien profond vers cette conversation", async () => {
    const conversation = makeConversation();

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: true,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(1);
    const [to, text] = sendWhatsAppTextMessage.mock.calls[0] as [string, string];
    expect(to).toBe("213654486224");
    expect(text).toContain("Nouvelle conversation");
    expect(text).toContain("tab=conversations");
    expect(text).toContain("id=conv-1");
  });

  it("alerte sur une demande de devis (transition false -> true), sans alerter si déjà connue", async () => {
    const conversation = makeConversation({ qualification: { quoteRequested: true } });

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
      previousQualification: { ...EMPTY_QUALIFICATION, quoteRequested: false },
    });
    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(1);
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Demande de devis");

    sendWhatsAppTextMessage.mockClear();

    // Un tour plus tard, quoteRequested est toujours true des deux côtés :
    // pas une nouvelle transition, donc pas de nouvelle alerte.
    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
      previousQualification: { ...EMPTY_QUALIFICATION, quoteRequested: true },
    });
    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
  });

  it("ignore la détection de devis si previousQualification n'est pas fourni (compatibilité)", async () => {
    const conversation = makeConversation({ qualification: { quoteRequested: true } });

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
  });

  it("alerte sur un passage en HUMAN_REQUIRED et sur un lead devenant HOT", async () => {
    const humanRequired = makeConversation({ status: "HUMAN_REQUIRED" });
    await notifyAdminIfNeeded({
      conversation: humanRequired,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Intervention humaine requise");

    sendWhatsAppTextMessage.mockClear();
    const becameHot = makeConversation({ score: "HOT" });
    await notifyAdminIfNeeded({
      conversation: becameHot,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "WARM",
    });
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Lead HOT");
  });

  it("une alerte WhatsApp qui échoue ne fait jamais planter l'appelant", async () => {
    sendWhatsAppTextMessage.mockRejectedValueOnce(new Error("réseau indisponible"));
    const conversation = makeConversation();

    await expect(
      notifyAdminIfNeeded({
        conversation,
        isNewConversation: true,
        previousStatus: "AI_ACTIVE",
        previousScore: "COLD",
      })
    ).resolves.toBeUndefined();
  });

  // Exigence explicite de l'investigation : un échec d'envoi (ex. numéro
  // admin non autorisé côté Meta pour un numéro de test) ne doit plus
  // jamais finir seulement en console.error invisible — il doit être
  // journalisé avec le détail de l'erreur Meta (lib/adminAlertLog.ts),
  // visible ensuite dans le dashboard admin.
  it("journalise l'échec avec le détail de l'erreur Meta (jamais seulement console.error)", async () => {
    sendWhatsAppTextMessage.mockRejectedValueOnce(
      new Error("Échec de l'envoi WhatsApp (400) : (#131030) Recipient phone number not in allowed list")
    );
    const conversation = makeConversation();

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: true,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(recordAdminAlertAttempt).toHaveBeenCalledTimes(1);
    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "213654486224",
        success: false,
        errorMessage: expect.stringContaining("not in allowed list"),
      })
    );
  });

  it("journalise le succès avec le wamid Meta réel (jamais une réussite supposée)", async () => {
    sendWhatsAppTextMessage.mockResolvedValueOnce("wamid.REAL123");
    const conversation = makeConversation();

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: true,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ to: "213654486224", success: true, metaMessageId: "wamid.REAL123" })
    );
  });
});
