import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Conversation, QualificationData } from "@/lib/types";

const { sendWhatsAppTextMessage, WhatsAppSendError } = vi.hoisted(() => {
  class WhatsAppSendError extends Error {
    readonly httpStatus: number;
    readonly metaErrorCode?: number;
    constructor(httpStatus: number, metaErrorCode?: number, message = "Échec de l'envoi WhatsApp") {
      super(message);
      this.name = "WhatsAppSendError";
      this.httpStatus = httpStatus;
      this.metaErrorCode = metaErrorCode;
    }
  }
  return {
    sendWhatsAppTextMessage: vi.fn<(to: string, body: string) => Promise<string>>(),
    WhatsAppSendError,
  };
});
vi.mock("@/lib/whatsapp", () => ({ sendWhatsAppTextMessage, WhatsAppSendError }));

const { recordAdminAlertAttempt } = vi.hoisted(() => ({
  recordAdminAlertAttempt: vi.fn(async () => {}),
}));
vi.mock("@/lib/adminAlertLog", () => ({ recordAdminAlertAttempt }));

const {
  notifyAdminIfNeeded,
  buildAdminDeepLink,
  maskPhone,
  getAdminAlertConfigStatus,
  recordAlertOutcome,
  sendTestAdminAlert,
} = await import("@/lib/adminAlerts");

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

  // Un événement qui AURAIT dû alerter mais ne peut pas (config absente)
  // doit être journalisé comme tel (`skipped: true`), pour répondre à
  // "sendAdminAlert est-il réellement appelé ?" sans disparaître
  // silencieusement avant même d'atteindre le journal.
  it("journalise une tentative 'skipped' quand ADMIN_ALERT_PHONE est absent", async () => {
    delete process.env.ADMIN_ALERT_PHONE;
    const conversation = makeConversation();

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: true,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ to: "", success: false, skipped: true })
    );
  });

  // Décision produit du 2026-12-11 : il n'existe plus aucune condition qui
  // supprime une alerte pour un message par ailleurs anodin (pas une
  // nouvelle conversation, pas de transition de statut/score/devis) — même
  // un message "neutre" d'un contact déjà connu doit alerter, l'admin
  // ayant explicitement confirmé préférer trop de notifications qu'en
  // manquer une.
  it("alerte même pour un message neutre d'un contact déjà connu, sans aucune transition", async () => {
    delete process.env.ADMIN_ALERT_PHONE;
    const conversation = makeConversation();

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ to: "", success: false, skipped: true })
    );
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

  // Scénario de validation explicitement demandé : un ANCIEN numéro (une
  // conversation qui a déjà des messages, donc isNewConversation=false)
  // envoie un nouveau message après une période d'inactivité — qu'elle
  // soit de 2 minutes ou de 2 mois, aucune fenêtre de temps n'est calculée
  // ni requise : chaque message entrant alerte, point final.
  it("alerte quand un ancien contact revient avec un nouveau message, sans attendre aucun délai", async () => {
    const conversation = makeConversation({
      messages: [
        { id: "m1", role: "user", content: "Message d'il y a longtemps", createdAt: "2026-01-01T00:00:00.000Z" },
        { id: "m2", role: "assistant", content: "Réponse IA", createdAt: "2026-01-01T00:00:05.000Z" },
        { id: "m3", role: "user", content: "Je reviens !", createdAt: "2026-01-01T00:02:05.000Z" },
      ],
    });

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(1);
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Nouveau message");
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Je reviens !");
  });

  // Scénario de validation explicitement demandé : plusieurs messages
  // successifs du même client doivent chacun déclencher leur propre
  // alerte — ni cooldown, ni limite "une seule par conversation".
  it("alerte sur chacun de plusieurs messages successifs du même client, sans cooldown ni limite", async () => {
    const conversation = makeConversation();

    for (let i = 0; i < 4; i++) {
      await notifyAdminIfNeeded({
        conversation,
        isNewConversation: false,
        previousStatus: "AI_ACTIVE",
        previousScore: "COLD",
      });
    }

    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(4);
  });

  it("étiquette la demande de devis sur la transition false -> true, et continue d'alerter ensuite (sans ré-étiqueter)", async () => {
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
    // pas une nouvelle transition, donc le libellé "Demande de devis" ne
    // doit plus être réutilisé — mais l'alerte elle-même doit quand même
    // partir (nouveau message = nouvelle alerte, toujours).
    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
      previousQualification: { ...EMPTY_QUALIFICATION, quoteRequested: true },
    });
    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(1);
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).not.toContain("Demande de devis");
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Nouveau message");
  });

  it("alerte quand même si previousQualification n'est pas fourni, avec le libellé générique (compatibilité)", async () => {
    const conversation = makeConversation({ qualification: { quoteRequested: true } });

    await notifyAdminIfNeeded({
      conversation,
      isNewConversation: false,
      previousStatus: "AI_ACTIVE",
      previousScore: "COLD",
    });

    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(1);
    expect(sendWhatsAppTextMessage.mock.calls[0][1]).toContain("Nouveau message");
  });

  // Scénario de validation explicitement demandé : intervention humaine.
  it("alerte immédiatement sur un passage en HUMAN_REQUIRED et sur un lead devenant HOT", async () => {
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

describe("maskPhone", () => {
  it("garde l'indicatif et les 2 derniers chiffres, masque le reste", () => {
    expect(maskPhone("213654486224")).toBe("213*******24");
  });

  it("masque entièrement un numéro trop court pour être tronqué sans risque", () => {
    expect(maskPhone("123")).toBe("***");
  });
});

describe("getAdminAlertConfigStatus", () => {
  it("signale configured=true avec le numéro masqué quand ADMIN_ALERT_PHONE est défini", () => {
    const status = getAdminAlertConfigStatus();
    expect(status).toEqual({ configured: true, maskedPhone: maskPhone("213654486224") });
  });

  it("signale configured=false sans exposer de valeur quand ADMIN_ALERT_PHONE est absent", () => {
    delete process.env.ADMIN_ALERT_PHONE;
    expect(getAdminAlertConfigStatus()).toEqual({ configured: false, maskedPhone: null });
  });
});

describe("recordAlertOutcome", () => {
  it("journalise un succès avec le wamid réel", async () => {
    const entry = await recordAlertOutcome({
      reason: "Test",
      to: "213654486224",
      result: { ok: true, metaMessageId: "wamid.ABC" },
    });
    expect(entry).toEqual({ reason: "Test", to: "213654486224", success: true, metaMessageId: "wamid.ABC" });
    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(entry);
  });

  it("extrait httpStatus et metaErrorCode d'un WhatsAppSendError", async () => {
    const error = new WhatsAppSendError(400, 131030, "Recipient phone number not in allowed list");
    const entry = await recordAlertOutcome({ reason: "Test", to: "213654486224", result: { ok: false, error } });
    expect(entry).toMatchObject({
      success: false,
      httpStatus: 400,
      metaErrorCode: 131030,
      errorMessage: expect.stringContaining("not in allowed list"),
    });
  });

  it("retombe sur un message d'erreur simple pour une erreur non structurée", async () => {
    const entry = await recordAlertOutcome({
      reason: "Test",
      to: "213654486224",
      result: { ok: false, error: new Error("panne réseau") },
    });
    expect(entry).toEqual({
      reason: "Test",
      to: "213654486224",
      success: false,
      errorMessage: "panne réseau",
    });
  });
});

describe("sendTestAdminAlert", () => {
  it("retourne configured:false sans tenter d'envoi si ADMIN_ALERT_PHONE est absent", async () => {
    delete process.env.ADMIN_ALERT_PHONE;
    const result = await sendTestAdminAlert();
    expect(result).toEqual({ configured: false });
    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
  });

  it("envoie un message de test réel et retourne le wamid en cas de succès", async () => {
    sendWhatsAppTextMessage.mockResolvedValueOnce("wamid.TEST1");
    const result = await sendTestAdminAlert();
    expect(result).toMatchObject({ configured: true, success: true, metaMessageId: "wamid.TEST1" });
    expect(sendWhatsAppTextMessage).toHaveBeenCalledWith("213654486224", expect.stringContaining("Test manuel"));
  });

  it("retourne l'erreur Meta structurée en cas d'échec, sans jamais la masquer", async () => {
    sendWhatsAppTextMessage.mockRejectedValueOnce(new WhatsAppSendError(400, 131047, "Window closed"));
    const result = await sendTestAdminAlert();
    expect(result).toMatchObject({ configured: true, success: false, httpStatus: 400, metaErrorCode: 131047 });
  });
});
