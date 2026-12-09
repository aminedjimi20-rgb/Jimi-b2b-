import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { getOrCreateConversationByPhone, updateConversation } from "@/lib/conversationsStore";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { sendWhatsAppTextMessage } = vi.hoisted(() => ({ sendWhatsAppTextMessage: vi.fn(async () => undefined) }));
vi.mock("@/lib/whatsapp", () => ({ sendWhatsAppTextMessage }));

const { POST } = await import("@/app/api/admin/conversations/[id]/reply/route");

const DATA_DIR = path.join(os.tmpdir(), "jimi-conversations-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  sendWhatsAppTextMessage.mockClear();
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function replyRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/conversations/x/reply", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

// Scénario : une conversation reprise par l'admin (statut HUMAN_ACTIVE,
// typiquement après que le client a demandé à parler à un humain) — l'admin
// répond manuellement, le message part bien par WhatsApp et reste tracé
// dans l'historique de la conversation.
describe("POST /api/admin/conversations/[id]/reply (reprise par un admin)", () => {
  it("envoie la réponse manuelle et l'ajoute à l'historique quand la conversation est HUMAN_ACTIVE", async () => {
    const conv = await getOrCreateConversationByPhone("0661112233");
    await updateConversation(conv.id, { status: "HUMAN_ACTIVE" });

    const res = await POST(replyRequest({ message: "Bonjour, je prends le relais sur votre demande." }), {
      params: Promise.resolve({ id: conv.id }),
    });
    expect(res.status).toBe(200);
    expect(sendWhatsAppTextMessage).toHaveBeenCalledWith("0661112233", "Bonjour, je prends le relais sur votre demande.");

    const json = await res.json();
    const lastMessage = json.conversation.messages[json.conversation.messages.length - 1];
    expect(lastMessage.content).toBe("Bonjour, je prends le relais sur votre demande.");
    expect(lastMessage.role).toBe("assistant");
  });

  // L'IA continue de répondre tant que l'admin n'a pas explicitement repris
  // la main (statut HUMAN_ACTIVE) — répondre manuellement pendant que l'IA
  // est encore active créerait une double réponse au client.
  it("refuse la réponse manuelle si l'admin n'a pas repris la main (conversation encore AI_ACTIVE)", async () => {
    const conv = await getOrCreateConversationByPhone("0661998877");

    const res = await POST(replyRequest({ message: "Bonjour" }), { params: Promise.resolve({ id: conv.id }) });
    expect(res.status).toBe(409);
    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
  });

  it("rejette un message vide sans jamais appeler l'API WhatsApp", async () => {
    const conv = await getOrCreateConversationByPhone("0661223344");
    await updateConversation(conv.id, { status: "HUMAN_ACTIVE" });

    const res = await POST(replyRequest({ message: "   " }), { params: Promise.resolve({ id: conv.id }) });
    expect(res.status).toBe(400);
    expect(sendWhatsAppTextMessage).not.toHaveBeenCalled();
  });
});
