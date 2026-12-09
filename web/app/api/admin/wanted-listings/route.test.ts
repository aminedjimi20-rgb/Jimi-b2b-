import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { POST } = await import("@/app/api/admin/wanted-listings/route");

const DATA_DIR = path.join(os.tmpdir(), "jimi-wanted-listings-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function postRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/wanted-listings", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/admin/wanted-listings", () => {
  // Sans ce lien, une recherche créée depuis le flux "accepter" d'une
  // demande reçue (achat) n'apparaîtrait jamais dans l'historique de
  // l'acheteur (onglet Acheteurs) — voir components/admin/BuyersTab.tsx.
  it("lie la recherche à l'acheteur passé en buyerId", async () => {
    const res = await POST(
      postRequest({ title: "Recherche hangar", category: "immobilier", status: "draft", buyerId: "buyer-123" })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.listing.buyerId).toBe("buyer-123");
  });

  it("buyerId reste null quand aucun acheteur n'est fourni (jamais inventé)", async () => {
    const res = await POST(postRequest({ title: "Recherche hangar", category: "immobilier", status: "draft" }));
    const json = await res.json();
    expect(json.listing.buyerId).toBeNull();
  });

  it("accepte une recherche de location (activity='location'), jamais mélangée avec une recherche d'achat", async () => {
    const res = await POST(
      postRequest({ title: "Recherche presse à louer", category: "machine", status: "draft", activity: "location" })
    );
    const json = await res.json();
    expect(json.listing.activity).toBe("location");
  });

  it("retombe sur 'vente' par défaut quand activity n'est pas fournie", async () => {
    const res = await POST(postRequest({ title: "Recherche presse", category: "machine", status: "draft" }));
    const json = await res.json();
    expect(json.listing.activity).toBe("vente");
  });
});
