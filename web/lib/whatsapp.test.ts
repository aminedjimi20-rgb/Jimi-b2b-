import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
  process.env.WHATSAPP_ACCESS_TOKEN = "test-token";
  vi.resetModules();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
});

async function loadWhatsapp() {
  return import("@/lib/whatsapp");
}

describe("sendWhatsAppTextMessage", () => {
  it("renvoie le wamid Meta sur un envoi réussi (jamais une confirmation vide)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ messages: [{ id: "wamid.ABC123" }] }), { status: 200 })
      )
    );
    const { sendWhatsAppTextMessage } = await loadWhatsapp();

    const messageId = await sendWhatsAppTextMessage("213777168962", "Test");

    expect(messageId).toBe("wamid.ABC123");
  });

  it("lève une erreur explicite avec le code HTTP et le corps Meta sur un échec (jamais silencieux)", async () => {
    // Un Response ne peut être lu qu'une fois (stream consommé) : une
    // nouvelle instance par appel, comme le ferait un vrai fetch.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              error: { message: "(#131030) Recipient phone number not in allowed list", code: 131030 },
            }),
            { status: 400 }
          )
      )
    );
    const { sendWhatsAppTextMessage } = await loadWhatsapp();

    await expect(sendWhatsAppTextMessage("213777168962", "Test")).rejects.toThrow(/400/);
    await expect(sendWhatsAppTextMessage("213777168962", "Test")).rejects.toThrow(
      /not in allowed list/
    );
  });

  // Exigence explicite : un code 200 seul ne doit jamais être interprété
  // comme une livraison réussie — il faut le wamid Meta dans le corps.
  it("traite un 200 sans id de message exploitable comme un échec, pas un succès supposé", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 })));
    const { sendWhatsAppTextMessage } = await loadWhatsapp();

    await expect(sendWhatsAppTextMessage("213777168962", "Test")).rejects.toThrow(
      /sans id de message exploitable/
    );
  });

  it("lève une erreur explicite si WHATSAPP_PHONE_NUMBER_ID ou WHATSAPP_ACCESS_TOKEN manque", async () => {
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    const { sendWhatsAppTextMessage } = await loadWhatsapp();

    await expect(sendWhatsAppTextMessage("213777168962", "Test")).rejects.toThrow(/non configurée/);
  });
});
