import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Machine } from "@/lib/types";
import type { BuyerProfile } from "@/lib/buyers";
import type { SellerProfile } from "@/lib/sellers";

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
  notifyAdminNewListing,
  notifyAdminNewInterest,
  notifyAdminNewLead,
  notifyAdminNewRegistration,
} = await import("@/lib/notifications");

const ORIGINAL_ADMIN_PHONE = process.env.ADMIN_ALERT_PHONE;

beforeEach(() => {
  sendWhatsAppTextMessage.mockReset().mockResolvedValue("wamid.DEFAULT");
  recordAdminAlertAttempt.mockClear();
  process.env.ADMIN_ALERT_PHONE = "213654486224";
});

afterEach(() => {
  process.env.ADMIN_ALERT_PHONE = ORIGINAL_ADMIN_PHONE;
});

const machine = { id: "mach-1", brand: "Haitian", model: "MA1200", tonnage: 120 } as Machine;

describe("notifyAdminNewListing", () => {
  it("envoie une alerte avec un lien profond vers l'annonce dans l'onglet 'pending'", async () => {
    await notifyAdminNewListing(machine);
    expect(sendWhatsAppTextMessage).toHaveBeenCalledTimes(1);
    const text = sendWhatsAppTextMessage.mock.calls[0][1] as string;
    expect(text).toContain("Nouvelle annonce");
    expect(text).toContain("tab=pending");
    expect(text).toContain("id=mach-1");
  });
});

describe("notifyAdminNewInterest", () => {
  it("envoie une alerte avec un lien profond vers le lead dans l'onglet 'machineLeads'", async () => {
    await notifyAdminNewInterest(machine, "lead-42");
    const text = sendWhatsAppTextMessage.mock.calls[0][1] as string;
    expect(text).toContain("Nouveau lead acheteur");
    expect(text).toContain("tab=machineLeads");
    expect(text).toContain("id=lead-42");
  });
});

describe("notifyAdminNewLead", () => {
  it("envoie une alerte avec un lien profond vers le lead dans l'onglet 'leads'", async () => {
    await notifyAdminNewLead("contact", { name: "Sami", message: "Besoin d'un devis" }, "lead-99");
    const text = sendWhatsAppTextMessage.mock.calls[0][1] as string;
    expect(text).toContain("Sami");
    expect(text).toContain("tab=leads");
    expect(text).toContain("id=lead-99");
  });
});

describe("notifyAdminNewRegistration", () => {
  it("alerte pour un nouvel acheteur avec un lien vers l'onglet 'buyers'", async () => {
    const buyer: BuyerProfile = {
      id: "buyer-1",
      name: "Yasmine",
      phone: "213600000001",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    await notifyAdminNewRegistration("buyer", buyer);
    const text = sendWhatsAppTextMessage.mock.calls[0][1] as string;
    expect(text).toContain("Nouvel acheteur");
    expect(text).toContain("tab=buyers");
    expect(text).toContain("id=buyer-1");
  });

  it("alerte pour un nouveau vendeur avec un lien vers l'onglet 'sellers'", async () => {
    const seller: SellerProfile = {
      id: "seller-1",
      name: "Reda",
      phone: "213600000002",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    await notifyAdminNewRegistration("seller", seller);
    const text = sendWhatsAppTextMessage.mock.calls[0][1] as string;
    expect(text).toContain("Nouveau vendeur");
    expect(text).toContain("tab=sellers");
    expect(text).toContain("id=seller-1");
  });

  it("n'envoie rien si ADMIN_ALERT_PHONE n'est pas configuré, et journalise la tentative comme 'skipped'", async () => {
    delete process.env.ADMIN_ALERT_PHONE;
    await notifyAdminNewRegistration("buyer", {
      id: "buyer-2",
      name: "X",
      phone: "213600000003",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ to: "", success: false, skipped: true })
    );
  });

  it("une erreur d'envoi WhatsApp ne fait jamais échouer l'appelant", async () => {
    sendWhatsAppTextMessage.mockRejectedValueOnce(new Error("timeout"));
    await expect(notifyAdminNewListing(machine)).resolves.toBeUndefined();
  });

  it("journalise l'échec avec le détail de l'erreur (jamais seulement console.error)", async () => {
    sendWhatsAppTextMessage.mockRejectedValueOnce(new Error("(#131030) Recipient phone number not in allowed list"));
    await notifyAdminNewListing(machine);
    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: "Nouvelle annonce à valider",
        success: false,
        errorMessage: expect.stringContaining("not in allowed list"),
      })
    );
  });

  it("journalise le succès avec le wamid Meta réel", async () => {
    sendWhatsAppTextMessage.mockResolvedValueOnce("wamid.REAL456");
    await notifyAdminNewListing(machine);
    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, metaMessageId: "wamid.REAL456" })
    );
  });

  it("journalise httpStatus et metaErrorCode pour une erreur WhatsAppSendError structurée", async () => {
    sendWhatsAppTextMessage.mockRejectedValueOnce(
      new WhatsAppSendError(400, 131047, "Window closed, template required")
    );
    await notifyAdminNewListing(machine);
    expect(recordAdminAlertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, httpStatus: 400, metaErrorCode: 131047 })
    );
  });
});
