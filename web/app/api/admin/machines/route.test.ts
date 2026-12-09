import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { notifyNewProduct } = vi.hoisted(() => ({ notifyNewProduct: vi.fn(async () => undefined) }));
vi.mock("@/lib/pushNotifications", () => ({ notifyNewProduct }));

const { POST } = await import("@/app/api/admin/machines/route");

const DATA_DIR = path.join(os.tmpdir(), "jimi-machines-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function postRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/machines", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

function baseMachine(overrides: Record<string, unknown> = {}) {
  return {
    brand: "Haitian",
    model: "MA1200",
    year: 2019,
    tonnage: 120,
    drive: "hydraulique",
    condition: "occasion",
    wilaya: "Alger",
    price: 2500000,
    priceOnRequest: false,
    description: "",
    ...overrides,
  };
}

describe("POST /api/admin/machines", () => {
  // Bug trouvé en construisant la fonctionnalité "Enregistrer la vente"
  // (dashboard financier) : buildMachine() ignorait toujours sellerId à la
  // création, même quand il était bien fourni dans la requête — jamais de
  // lien vendeur possible depuis le formulaire admin "Machines".
  it("lie la machine au vendeur passé en sellerId", async () => {
    const res = await POST(postRequest(baseMachine({ sellerId: "seller-123" })));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.machine.sellerId).toBe("seller-123");
  });

  it("sellerId reste null quand aucun vendeur n'est fourni (jamais inventé)", async () => {
    const res = await POST(postRequest(baseMachine()));
    const json = await res.json();
    expect(json.machine.sellerId).toBeNull();
  });

  it("accepte une machine proposée en location (activity='location')", async () => {
    const res = await POST(postRequest(baseMachine({ activity: "location" })));
    const json = await res.json();
    expect(json.machine.activity).toBe("location");
  });

  it("retombe sur 'vente' par défaut quand activity n'est pas fournie", async () => {
    const res = await POST(postRequest(baseMachine()));
    const json = await res.json();
    expect(json.machine.activity).toBe("vente");
  });
});
