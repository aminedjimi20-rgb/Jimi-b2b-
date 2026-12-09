import { describe, it, expect } from "vitest";
import { searchParts, searchMachines } from "@/lib/catalogSearch";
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

function makeMachine(overrides: Partial<PublicMachine> & { id: string }): PublicMachine {
  return {
    slug: overrides.id,
    brand: "Haitian",
    model: "MA900",
    year: 2018,
    tonnage: 90,
    drive: "hydraulique",
    category: "injection",
    condition: "occasion",
    status: "published",
    featured: false,
    wilaya: "Alger",
    price: 1000000,
    priceOnRequest: false,
    specs: {} as PublicMachine["specs"],
    description: "",
    worksPerformed: [],
    defects: [],
    accessories: [],
    isDemo: false,
    ...overrides,
  } as PublicMachine;
}

describe("searchParts", () => {
  it("trouve une référence exacte même noyée parmi plus de 20 pièces de la même catégorie", () => {
    // Reproduit le scénario réel (MAX_PARTS_PER_CATEGORY = 20 dans
    // knowledgeBase.ts) : la pièce cible n'apparaîtrait pas dans un simple
    // "slice(0, 20)" si elle est listée en dernier.
    const filler = Array.from({ length: 25 }, (_, i) =>
      makePart({ id: `filler-${i}`, reference: `AUTRE-${i}`, name: `Pièce ${i}` })
    );
    const target = makePart({ id: "ssr-40la", reference: "SSR-40LA", name: "Relais statique", brand: "Fotek" });
    const allParts = [...filler, target];

    const results = searchParts("Bonjour, avez-vous un relais statique SSR-40LA disponible ?", allParts);

    expect(results[0].slug).toBe("ssr-40la");
  });

  it("ignore les pièces non publiées (brouillon ou archivée)", () => {
    const draft = makePart({ id: "p1", reference: "SSR-40LA", status: "draft" });
    const archived = makePart({ id: "p2", reference: "SSR-40LB", status: "archived" });
    expect(searchParts("SSR-40LA", [draft])).toHaveLength(0);
    expect(searchParts("SSR-40LB", [archived])).toHaveLength(0);
  });

  // Comme pour les machines : réservée/vendue restent réelles et trouvables
  // (juste plus achetables), seules "draft" et "archived" sont masquées.
  it("inclut les pièces réservées ou vendues (toujours réelles, juste plus achetables)", () => {
    const reserved = makePart({ id: "p3", reference: "SSR-40LC", status: "reserved" });
    const sold = makePart({ id: "p4", reference: "SSR-40LD", status: "sold" });
    expect(searchParts("SSR-40LC", [reserved])).toHaveLength(1);
    expect(searchParts("SSR-40LD", [sold])).toHaveLength(1);
  });

  it("retourne un tableau vide pour une requête trop courte/vide", () => {
    const part = makePart({ id: "p1", reference: "SSR-40LA" });
    expect(searchParts("ok", [part])).toHaveLength(0);
    expect(searchParts("", [part])).toHaveLength(0);
  });

  it("classe une correspondance de marque/nom avant une pièce non pertinente", () => {
    const relay = makePart({ id: "relay", reference: "SSR-25DA", brand: "Fotek", name: "Relais statique" });
    const unrelated = makePart({ id: "unrelated", reference: "X-1", name: "Joint hydraulique" });
    const results = searchParts("je cherche un relais statique Fotek", [unrelated, relay]);
    expect(results[0].slug).toBe("relay");
  });
});

describe("searchMachines", () => {
  it("trouve une machine par tonnage et marque", () => {
    const target = makeMachine({ id: "haitian-160", brand: "Haitian", tonnage: 160 });
    const other = makeMachine({ id: "engel-250", brand: "Engel", tonnage: 250 });
    const results = searchMachines("je cherche une Haitian 160 tonnes", [other, target]);
    expect(results[0].slug).toBe("haitian-160");
  });

  it("ignore les machines non publiées", () => {
    const draft = makeMachine({ id: "m1", brand: "Haitian", tonnage: 160, status: "draft" });
    expect(searchMachines("Haitian 160", [draft])).toHaveLength(0);
  });
});
