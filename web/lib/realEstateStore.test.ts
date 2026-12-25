import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import {
  getRealEstateListings,
  getRealEstateListingById,
  getPublicRealEstateListings,
  getPublicRealEstateListingBySlug,
  addRealEstateListing,
  updateRealEstateListing,
  deleteRealEstateListing,
  type RealEstateInput,
} from "@/lib/realEstateStore";

const DATA_DIR = path.join(os.tmpdir(), "jimi-real-estate-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

function makeInput(overrides: Partial<RealEstateInput> = {}): RealEstateInput {
  return {
    kind: "hangar",
    activity: "vente",
    title: "Hangar industriel 800m²",
    wilaya: "Alger",
    price: 15_000_000,
    priceOnRequest: false,
    description: "Hangar avec quai de chargement",
    status: "draft",
    ...overrides,
  };
}

describe("realEstateStore", () => {
  it("addRealEstateListing crée un bien avec un slug unique, jamais publié par défaut", async () => {
    const listing = await addRealEstateListing(makeInput());
    expect(listing.slug).toBeTruthy();
    expect(listing.available).toBe(true);
    expect(listing.status).toBe("draft");
    expect(listing.isDemo).toBe(false);
  });

  it("deux biens avec le même titre obtiennent des slugs distincts", async () => {
    const a = await addRealEstateListing(makeInput());
    const b = await addRealEstateListing(makeInput());
    expect(a.slug).not.toBe(b.slug);
  });

  it("getRealEstateListingById renvoie null pour un id inconnu", async () => {
    expect(await getRealEstateListingById("inconnu")).toBeNull();
  });

  it("updateRealEstateListing fusionne les champs sans perdre les autres", async () => {
    const listing = await addRealEstateListing(makeInput());
    const updated = await updateRealEstateListing(listing.id, { price: 12_000_000 });
    expect(updated?.price).toBe(12_000_000);
    expect(updated?.title).toBe("Hangar industriel 800m²");
  });

  it("deleteRealEstateListing retire l'enregistrement", async () => {
    const listing = await addRealEstateListing(makeInput());
    await deleteRealEstateListing(listing.id);
    expect(await getRealEstateListingById(listing.id)).toBeNull();
  });

  // Scénario équivalent à "pièce vendue masquée du catalogue public" (section
  // Phase 4) appliqué à l'immobilier : un bien vendu/loué ne doit plus
  // apparaître comme disponible publiquement, mais reste consultable en admin.
  it("un bien vendu disparaît du catalogue public mais reste consultable dans l'administration", async () => {
    const listing = await addRealEstateListing(makeInput({ status: "published" }));
    expect(await getPublicRealEstateListings()).toHaveLength(1);

    await updateRealEstateListing(listing.id, { status: "sold", available: false });

    const publicListings = await getPublicRealEstateListings();
    expect(publicListings).toHaveLength(0);

    const allListings = await getRealEstateListings();
    expect(allListings).toHaveLength(1);
    expect(allListings[0].status).toBe("sold");
  });

  it("un bien loué (location) disparaît aussi du catalogue public", async () => {
    const listing = await addRealEstateListing(makeInput({ activity: "location", status: "published" }));
    await updateRealEstateListing(listing.id, { status: "rented", available: false });
    expect(await getPublicRealEstateListings()).toHaveLength(0);
  });

  it("un bien brouillon ou en attente de validation n'apparaît jamais publiquement", async () => {
    await addRealEstateListing(makeInput({ status: "draft" }));
    await addRealEstateListing(makeInput({ status: "pending" }));
    expect(await getPublicRealEstateListings()).toHaveLength(0);
  });

  it("getPublicRealEstateListingBySlug retrouve un bien publié par son slug", async () => {
    const listing = await addRealEstateListing(makeInput({ status: "published", title: "Terrain unique" }));
    const found = await getPublicRealEstateListingBySlug(listing.slug);
    expect(found?.id).toBe(listing.id);
  });

  it("getPublicRealEstateListingBySlug ne renvoie jamais un bien non publié", async () => {
    const listing = await addRealEstateListing(makeInput({ status: "pending", title: "Terrain en attente" }));
    expect(await getPublicRealEstateListingBySlug(listing.slug)).toBeNull();
  });

  it("stocke une vidéo (optionnelle) et la conserve lors d'une mise à jour", async () => {
    const listing = await addRealEstateListing(makeInput());
    expect(listing.videoUrl).toBeNull();

    const added = await addRealEstateListing(makeInput({ videoUrl: "https://res.cloudinary.com/demo/video/upload/v1/hangar.mp4" }));
    expect(added.videoUrl).toBe("https://res.cloudinary.com/demo/video/upload/v1/hangar.mp4");

    const updated = await updateRealEstateListing(listing.id, { videoUrl: "https://res.cloudinary.com/demo/video/upload/v1/terrain.mp4" });
    expect(updated?.videoUrl).toBe("https://res.cloudinary.com/demo/video/upload/v1/terrain.mp4");
    expect(updated?.title).toBe(listing.title);
  });
});
