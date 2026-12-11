import { describe, it, expect, vi, beforeEach } from "vitest";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { sendTestAdminAlert } = vi.hoisted(() => ({
  sendTestAdminAlert: vi.fn<() => Promise<Record<string, unknown>>>(async () => ({ configured: false })),
}));
vi.mock("@/lib/adminAlerts", () => ({ sendTestAdminAlert }));

const { POST } = await import("@/app/api/admin/alert-log/test/route");

beforeEach(() => {
  isAdminAuthenticated.mockReset().mockResolvedValue(true);
  sendTestAdminAlert.mockReset().mockResolvedValue({ configured: false });
});

describe("POST /api/admin/alert-log/test", () => {
  it("refuse une requête non authentifiée, sans déclencher d'envoi", async () => {
    isAdminAuthenticated.mockResolvedValue(false);
    const res = await POST();
    expect(res.status).toBe(401);
    expect(sendTestAdminAlert).not.toHaveBeenCalled();
  });

  it("renvoie configured:false sans avoir tenté d'envoi quand ADMIN_ALERT_PHONE est absent", async () => {
    sendTestAdminAlert.mockResolvedValue({ configured: false });
    const res = await POST();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toEqual({ configured: false });
  });

  it("renvoie le wamid réel en cas de succès", async () => {
    sendTestAdminAlert.mockResolvedValue({
      configured: true,
      success: true,
      metaMessageId: "wamid.TEST1",
      reason: "🧪 Test manuel",
      to: "213654486224",
    });
    const res = await POST();
    const json = (await res.json()) as { success: boolean; metaMessageId: string };
    expect(json.success).toBe(true);
    expect(json.metaMessageId).toBe("wamid.TEST1");
  });

  it("renvoie le détail structuré de l'erreur Meta en cas d'échec", async () => {
    sendTestAdminAlert.mockResolvedValue({
      configured: true,
      success: false,
      httpStatus: 400,
      metaErrorCode: 131030,
      errorMessage: "Recipient phone number not in allowed list",
      reason: "🧪 Test manuel",
      to: "213654486224",
    });
    const res = await POST();
    const json = (await res.json()) as { success: boolean; httpStatus: number; metaErrorCode: number };
    expect(json.success).toBe(false);
    expect(json.httpStatus).toBe(400);
    expect(json.metaErrorCode).toBe(131030);
  });
});
