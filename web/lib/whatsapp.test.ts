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

  // Exigence explicite de l'investigation Phase 7 : capturer le code HTTP
  // réel et le code d'erreur Meta sous forme structurée (pas seulement un
  // message texte à re-parser), pour que le dashboard puisse afficher un
  // diagnostic exploitable (ex. 131030 = numéro non autorisé en test).
  it("lève un WhatsAppSendError avec httpStatus et metaErrorCode structurés", async () => {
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
    const { sendWhatsAppTextMessage, WhatsAppSendError } = await loadWhatsapp();

    const error = await sendWhatsAppTextMessage("213777168962", "Test").catch((e) => e);
    expect(error).toBeInstanceOf(WhatsAppSendError);
    expect(error.httpStatus).toBe(400);
    expect(error.metaErrorCode).toBe(131030);
    expect(error.metaErrorMessage).toContain("not in allowed list");
  });

  it("inclut l'explication connue d'un code d'erreur Meta dans le message (ex. fenêtre 24h fermée)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        async () =>
          new Response(JSON.stringify({ error: { message: "Message window expired", code: 131047 } }), {
            status: 400,
          })
      )
    );
    const { sendWhatsAppTextMessage } = await loadWhatsapp();

    await expect(sendWhatsAppTextMessage("213777168962", "Test")).rejects.toThrow(/fenêtre de conversation de 24h/i);
  });

  it("ne construit aucun corps JSON invalide en WhatsAppSendError : garde rawBody tel quel", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("<html>502</html>", { status: 502 })));
    const { sendWhatsAppTextMessage, WhatsAppSendError } = await loadWhatsapp();

    const error = await sendWhatsAppTextMessage("213777168962", "Test").catch((e) => e);
    expect(error).toBeInstanceOf(WhatsAppSendError);
    expect(error.httpStatus).toBe(502);
    expect(error.metaErrorCode).toBeUndefined();
    expect(error.rawBody).toBe("<html>502</html>");
  });
});

describe("describeMetaErrorCode", () => {
  it("retourne une explication connue pour un code répertorié", async () => {
    const { describeMetaErrorCode } = await loadWhatsapp();
    expect(describeMetaErrorCode(131030)).toMatch(/non autorisé/);
  });

  it("retourne null pour un code inconnu ou absent", async () => {
    const { describeMetaErrorCode } = await loadWhatsapp();
    expect(describeMetaErrorCode(999999)).toBeNull();
    expect(describeMetaErrorCode(undefined)).toBeNull();
  });
});
