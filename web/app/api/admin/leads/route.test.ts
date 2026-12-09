import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { getLeads, updateLeadStatus, deleteLead } = vi.hoisted(() => ({
  getLeads: vi.fn(async () => []),
  updateLeadStatus: vi.fn(async () => undefined),
  deleteLead: vi.fn(async () => undefined),
}));
vi.mock("@/lib/leads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/leads")>();
  return { ...actual, getLeads, updateLeadStatus, deleteLead };
});

const { PATCH, DELETE } = await import("@/app/api/admin/leads/route");

beforeEach(() => {
  vi.clearAllMocks();
});

function patchRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/leads", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("PATCH /api/admin/leads", () => {
  it("accepte un des 5 statuts valides (ex. refused_archived pour l'archivage doux)", async () => {
    const res = await PATCH(patchRequest({ id: "lead-1", status: "refused_archived" }));
    expect(res.status).toBe(200);
    expect(updateLeadStatus).toHaveBeenCalledWith("lead-1", "refused_archived");
  });

  it("rejette un statut inconnu plutôt que de l'enregistrer tel quel", async () => {
    const res = await PATCH(patchRequest({ id: "lead-1", status: "contacted" }));
    expect(res.status).toBe(400);
    expect(updateLeadStatus).not.toHaveBeenCalled();
  });

  it("rejette une requête sans statut", async () => {
    const res = await PATCH(patchRequest({ id: "lead-1" }));
    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/admin/leads", () => {
  it("reste disponible mais n'est plus le chemin utilisé par l'admin (archivage doux via PATCH à la place)", async () => {
    const req = new NextRequest("http://localhost/api/admin/leads?id=lead-1", { method: "DELETE" });
    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(deleteLead).toHaveBeenCalledWith("lead-1");
  });
});
