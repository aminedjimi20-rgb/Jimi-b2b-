import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Part } from "@/lib/types";
import type { PublicMachine } from "@/lib/data";

function makePart(overrides: Partial<Part> & { id: string }): Part {
  return {
    slug: overrides.id,
    category: "automatisme",
    name: "Pièce générique",
    reference: "REF-0000",
    condition: "occasion",
    price: 10000,
    priceOnRequest: false,
    photos: [],
    status: "published",
    isDemo: false,
    description: "",
    ...overrides,
  } as Part;
}

const { getPublicMachines, getPublicParts } = vi.hoisted(() => ({
  getPublicMachines: vi.fn<() => Promise<PublicMachine[]>>(),
  getPublicParts: vi.fn<() => Promise<Part[]>>(),
}));
vi.mock("@/lib/data", () => ({ getPublicMachines, getPublicParts }));

const { getBusinessInfo } = vi.hoisted(() => ({
  getBusinessInfo: vi.fn(async () => ({
    brands: [],
    services: [],
    interventionZones: [],
    conditions: "",
    faq: [],
    notes: "",
  })),
}));
vi.mock("@/lib/businessInfoStore", () => ({ getBusinessInfo }));

const { buildKnowledgeBase } = await import("@/lib/ai/knowledgeBase");

beforeEach(() => {
  getPublicMachines.mockReset().mockResolvedValue([]);
  getPublicParts.mockReset().mockResolvedValue([]);
});

describe("buildKnowledgeBase", () => {
  it("sans searchQuery, n'ajoute pas de section de correspondances probables", async () => {
    const kb = await buildKnowledgeBase();
    expect(kb.text).not.toContain("CORRESPONDANCE(S) PROBABLE(S)");
  });

  it("retrouve une référence précise au-delà du plafond par catégorie (MAX_PARTS_PER_CATEGORY)", async () => {
    // 25 pièces "automatisme" (> plafond de 20) + la cible en dernière
    // position : sans la recherche dédiée, elle serait tronquée de
    // l'aperçu du catalogue.
    const filler = Array.from({ length: 25 }, (_, i) =>
      makePart({ id: `filler-${i}`, reference: `AUTRE-${i}` })
    );
    const target = makePart({ id: "ssr-40la", reference: "SSR-40LA", name: "Relais statique", brand: "Fotek" });
    getPublicParts.mockResolvedValue([...filler, target]);

    const kb = await buildKnowledgeBase("Avez-vous un relais statique SSR-40LA ?");

    expect(kb.text).toContain("CORRESPONDANCE(S) PROBABLE(S)");
    expect(kb.text).toContain("SSR-40LA");
    // Et surtout : disponible pour la vérification de matchedProducts même
    // si en dehors des 20 premiers de sa catégorie dans l'aperçu général.
    expect(kb.parts.some((p) => p.slug === "ssr-40la")).toBe(true);
  });

  it("n'ajoute rien pour une requête sans correspondance", async () => {
    getPublicParts.mockResolvedValue([makePart({ id: "p1", reference: "X-1" })]);
    const kb = await buildKnowledgeBase("bonjour comment allez-vous");
    expect(kb.text).not.toContain("CORRESPONDANCE(S) PROBABLE(S)");
  });
});
