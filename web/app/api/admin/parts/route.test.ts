import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { notifyNewProduct } = vi.hoisted(() => ({ notifyNewProduct: vi.fn(async () => undefined) }));
vi.mock("@/lib/pushNotifications", () => ({ notifyNewProduct }));

const { POST } = await import("@/app/api/admin/parts/route");

const DATA_DIR = path.join(os.tmpdir(), "jimi-parts-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function postRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/parts", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/admin/parts", () => {
  // Sans ce lien, une pièce créée depuis la fiche vendeur (ou le flux
  // "accepter" d'une demande reçue) n'apparaîtrait jamais dans l'historique
  // du vendeur (onglet Vendeurs) — voir components/admin/SellersTab.tsx.
  it("lie la pièce au vendeur passé en sellerId", async () => {
    const res = await POST(
      postRequest({
        category: "electrique",
        name: "Carte test",
        reference: "REF-1",
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status: "draft",
        sellerId: "seller-123",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.part.sellerId).toBe("seller-123");
  });

  it("sellerId reste null quand aucun vendeur n'est fourni (jamais inventé)", async () => {
    const res = await POST(
      postRequest({
        category: "electrique",
        name: "Carte test",
        reference: "REF-2",
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status: "draft",
      })
    );
    const json = await res.json();
    expect(json.part.sellerId).toBeNull();
  });
});
