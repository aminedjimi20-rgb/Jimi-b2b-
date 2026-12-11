import { describe, it, expect, vi, beforeEach } from "vitest";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { getRecentAdminAlertAttempts } = vi.hoisted(() => ({
  getRecentAdminAlertAttempts: vi.fn<(limit?: number) => Promise<Record<string, unknown>[]>>(async () => []),
}));
vi.mock("@/lib/adminAlertLog", () => ({ getRecentAdminAlertAttempts }));

const { GET } = await import("@/app/api/admin/alert-log/route");

beforeEach(() => {
  isAdminAuthenticated.mockReset().mockResolvedValue(true);
  getRecentAdminAlertAttempts.mockReset().mockResolvedValue([]);
});

describe("GET /api/admin/alert-log", () => {
  it("refuse une requête non authentifiée", async () => {
    isAdminAuthenticated.mockResolvedValue(false);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("renvoie les tentatives récentes pour un admin authentifié", async () => {
    getRecentAdminAlertAttempts.mockResolvedValue([
      { id: "1", createdAt: "2026-01-01T00:00:00.000Z", reason: "Nouvelle conversation", to: "213777168962", success: false, errorMessage: "400" },
    ]);

    const res = await GET();
    const json = (await res.json()) as { attempts: unknown[] };

    expect(res.status).toBe(200);
    expect(json.attempts).toHaveLength(1);
  });
});
