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

  // Les 3 nouveaux statuts du cycle de vie (en plus de draft/published).
  it.each(["reserved", "sold", "archived"] as const)("accepte le statut '%s'", async (status) => {
    const res = await POST(
      postRequest({
        category: "electrique",
        name: "Carte test",
        reference: `REF-${status}`,
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status,
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.part.status).toBe(status);
  });

  // Bug trouvé en auditant ce fichier : l'ancien code faisait
  // `status === "draft" ? "draft" : "published"`, ce qui publiait
  // automatiquement une pièce dès que "status" contenait une valeur
  // inconnue (faute de frappe, champ absent mal typé...). Le repli sûr est
  // "draft", jamais "published".
  it("une valeur de statut inconnue retombe sur 'draft', jamais 'published'", async () => {
    const res = await POST(
      postRequest({
        category: "electrique",
        name: "Carte test",
        reference: "REF-unknown",
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status: "n_importe_quoi",
      })
    );
    const json = await res.json();
    expect(json.part.status).toBe("draft");
  });

  it("accepte une pièce proposée en location (activity='location')", async () => {
    const res = await POST(
      postRequest({
        category: "electrique",
        name: "Outillage test",
        reference: "REF-location",
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status: "draft",
        activity: "location",
      })
    );
    const json = await res.json();
    expect(json.part.activity).toBe("location");
  });

  it("retombe sur 'vente' par défaut quand activity n'est pas fournie", async () => {
    const res = await POST(
      postRequest({
        category: "electrique",
        name: "Carte test",
        reference: "REF-default-activity",
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status: "draft",
      })
    );
    const json = await res.json();
    expect(json.part.activity).toBe("vente");
  });
});
