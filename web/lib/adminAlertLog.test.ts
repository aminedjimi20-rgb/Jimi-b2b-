import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { recordAdminAlertAttempt, getRecentAdminAlertAttempts } from "@/lib/adminAlertLog";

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
});
