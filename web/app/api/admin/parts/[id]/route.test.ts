import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { addRuntimePart } from "@/lib/partsStore";

const { isAdminAuthenticated } = vi.hoisted(() => ({ isAdminAuthenticated: vi.fn(async () => true) }));
vi.mock("@/lib/adminAuth", () => ({ isAdminAuthenticated }));

const { notifyNewProduct } = vi.hoisted(() => ({ notifyNewProduct: vi.fn(async () => undefined) }));
vi.mock("@/lib/pushNotifications", () => ({ notifyNewProduct }));

const { PATCH } = await import("@/app/api/admin/parts/[id]/route");

const DATA_DIR = path.join(os.tmpdir(), "jimi-parts-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function patchRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/parts/x", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("PATCH /api/admin/parts/[id]", () => {
  it.each(["reserved", "sold", "archived"] as const)(
    "permet de faire passer une pièce au statut '%s'",
    async (status) => {
      const part = await addRuntimePart({
        category: "electrique",
        name: "Carte test",
        reference: "REF-1",
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status: "published",
      });

      const res = await PATCH(patchRequest({ status }), { params: Promise.resolve({ id: part.id }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.part.status).toBe(status);
    }
  );

  // Scénario complet : une pièce réservée est ensuite vendue — chaque
  // transition est indépendante et persistée, jamais un statut "fantôme"
  // qui ignorerait la transition précédente.
  it("une pièce réservée peut ensuite être marquée vendue (transition réservée → vendue)", async () => {
    const part = await addRuntimePart({
      category: "electrique",
      name: "Carte test",
      reference: "REF-sequence",
      condition: "occasion",
      description: "",
      price: 15000,
      priceOnRequest: false,
      photos: [],
      status: "published",
    });

    const reservedRes = await PATCH(patchRequest({ status: "reserved" }), {
      params: Promise.resolve({ id: part.id }),
    });
    expect((await reservedRes.json()).part.status).toBe("reserved");

    const soldRes = await PATCH(patchRequest({ status: "sold" }), { params: Promise.resolve({ id: part.id }) });
    const soldJson = await soldRes.json();
    expect(soldJson.part.status).toBe("sold");
    // Les autres champs (prix notamment) ne doivent jamais être perdus en
    // cours de route par une transition de statut.
    expect(soldJson.part.price).toBe(15000);
  });

  it("rejette un statut inconnu plutôt que de l'enregistrer tel quel", async () => {
    const part = await addRuntimePart({
      category: "electrique",
      name: "Carte test",
      reference: "REF-2",
      condition: "occasion",
      description: "",
      price: null,
      priceOnRequest: true,
      photos: [],
      status: "published",
    });

    const res = await PATCH(patchRequest({ status: "n_importe_quoi" }), {
      params: Promise.resolve({ id: part.id }),
    });
    expect(res.status).toBe(400);
  });
});
