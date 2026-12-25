import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { recordAdminAlertAttempt, getRecentAdminAlertAttempts, updateAdminAlertDeliveryStatus } from "@/lib/adminAlertLog";

const DATA_DIR = path.join(os.tmpdir(), "jimi-admin-alert-log");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

describe("adminAlertLog", () => {
  it("ne renvoie rien tant qu'aucune tentative n'a été journalisée", async () => {
    expect(await getRecentAdminAlertAttempts()).toEqual([]);
  });

  it("enregistre un succès avec le wamid Meta", async () => {
    await recordAdminAlertAttempt({
      reason: "Nouvelle conversation",
      to: "213777168962",
      success: true,
      metaMessageId: "wamid.ABC",
    });

    const [entry] = await getRecentAdminAlertAttempts();
    expect(entry.success).toBe(true);
    expect(entry.metaMessageId).toBe("wamid.ABC");
    expect(entry.to).toBe("213777168962");
    expect(entry.id).toBeTruthy();
    expect(entry.createdAt).toBeTruthy();
  });

  it("enregistre un échec avec le message d'erreur", async () => {
    await recordAdminAlertAttempt({
      reason: "Nouvelle conversation",
      to: "213777168962",
      success: false,
      errorMessage: "Échec de l'envoi WhatsApp (400) : Recipient phone number not in allowed list",
    });

    const [entry] = await getRecentAdminAlertAttempts();
    expect(entry.success).toBe(false);
    expect(entry.errorMessage).toContain("not in allowed list");
  });

  it("renvoie les entrées les plus récentes en premier", async () => {
    await recordAdminAlertAttempt({ reason: "Premier", to: "213777168962", success: true, metaMessageId: "1" });
    await recordAdminAlertAttempt({ reason: "Second", to: "213777168962", success: true, metaMessageId: "2" });

    const entries = await getRecentAdminAlertAttempts();
    expect(entries[0].reason).toBe("Second");
    expect(entries[1].reason).toBe("Premier");
  });

  it("respecte la limite demandée", async () => {
    for (let i = 0; i < 5; i++) {
      await recordAdminAlertAttempt({ reason: `Tentative ${i}`, to: "213777168962", success: true });
    }

    expect(await getRecentAdminAlertAttempts(2)).toHaveLength(2);
  });

  it("met à jour le statut de livraison d'une entrée existante par wamid", async () => {
    await recordAdminAlertAttempt({
      reason: "🧪 Test manuel",
      to: "213777168962",
      success: true,
      metaMessageId: "wamid.XYZ",
    });

    const updated = await updateAdminAlertDeliveryStatus("wamid.XYZ", "failed", {
      code: 131047,
      message: "Fenêtre de conversation de 24h fermée",
    });
    expect(updated).toBe(true);

    const [entry] = await getRecentAdminAlertAttempts();
    expect(entry.deliveryStatus).toBe("failed");
    expect(entry.deliveryErrorCode).toBe(131047);
    expect(entry.deliveryErrorMessage).toContain("24h");
    expect(entry.deliveryStatusUpdatedAt).toBeTruthy();
    // Le succès synchrone initial (wamid réel accepté par Meta) reste
    // inchangé : seule la vérité asynchrone de livraison s'y ajoute.
    expect(entry.success).toBe(true);
  });

  it("ignore silencieusement un wamid qui ne correspond à aucune entrée journalisée", async () => {
    // Statut de livraison d'un message envoyé par l'IA à un client, jamais
    // journalisé dans adminAlertLog — ne doit jamais planter.
    const updated = await updateAdminAlertDeliveryStatus("wamid.INCONNU", "delivered");
    expect(updated).toBe(false);
  });
});
