import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { findPossibleDuplicate, createFromOperation } from "@/lib/commercialOperationsRouting";
import { emptyOperationFields, type CommercialOperation, type OperationFields, type OperationKind } from "@/lib/commercialOperations";
import { getMachines, getParts } from "@/lib/data";
import { getWantedListings } from "@/lib/wantedListingsStore";
import { getRealEstateListings } from "@/lib/realEstateStore";
import { getSellers } from "@/lib/sellers";
import { getLeads } from "@/lib/leads";

/**
 * lib/commercialOperationsRouting.ts route les propositions validées vers
 * les stores RÉELS (machines/pièces/recherches/leads) — ces tests exercent
 * les vrais stores de secours sur fichier (pas de Firestore dans cet
 * environnement), comme le reste du projet.
 */

const DATA_DIRS = [
  "jimi-machines-store",
  "jimi-parts-store",
  "jimi-wanted-listings-store",
  "jimi-real-estate-store",
  "jimi-sellers-store",
  "jimi-buyers-store",
  "jimi-leads",
].map((name) => path.join(os.tmpdir(), name));

async function resetStores() {
  await Promise.all(DATA_DIRS.map((dir) => fs.rm(dir, { recursive: true, force: true })));
}

beforeEach(resetStores);
afterEach(resetStores);

function makeOperation(overrides: Partial<CommercialOperation> = {}): CommercialOperation {
  const fields: OperationFields = { ...emptyOperationFields(), ...overrides.fields };
  return {
    id: "op-1",
    conversationId: "conv-1",
    contactPhone: "0654486224",
    contactName: "Karim",
    kind: "sell_machine",
    status: "proposed",
    missingFields: [],
    photos: [],
    selectedPhotos: [],
    possibleDuplicate: null,
    resultRef: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
    fields,
  };
}

describe("createFromOperation", () => {
  it("sell_machine complet : crée une machine en attente de revue, jamais publiée directement", async () => {
    const op = makeOperation({
      kind: "sell_machine",
      fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200", tonnage: "120", location: "Alger" },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.resultRef.collection).toBe("machines");

    const machines = await getMachines();
    const created = machines.find((m) => m.id === result.resultRef.id);
    expect(created?.status).toBe("pending");
    expect(created?.sourceConversationId).toBe("conv-1");
  });

  // Régression : le champ "tonnage" de l'opération est vide par défaut tant
  // que l'admin ne l'a pas renseigné lui-même — la création doit alors
  // retomber sur requestedTonnage/detectedTonnageFromPhoto, qui sont du
  // texte libre (ex. "160T"), jamais un nombre pur.
  it("sell_machine sans le champ 'tonnage' rempli : retombe sur requestedTonnage même au format texte (\"160T\")", async () => {
    const op = makeOperation({
      kind: "sell_machine",
      fields: {
        ...emptyOperationFields(),
        brand: "Haitian",
        model: "MA1200",
        tonnage: "",
        requestedTonnage: "160T",
        location: "Alger",
      },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const machines = await getMachines();
    const created = machines.find((m) => m.id === result.resultRef.id);
    expect(created?.tonnage).toBe(160);
  });

  // Scénario 3 : une demande de pièce (buy_part) est routée vers les
  // recherches publiées ("Recherché"), jamais vers les annonces de vente.
  // Vérifie aussi que la quantité extraite de la conversation est conservée
  // sur l'enregistrement créé (risque résiduel corrigé après l'audit).
  it("buy_part : crée une recherche de pièce en brouillon avec la quantité conservée, jamais publiée automatiquement", async () => {
    const op = makeOperation({
      kind: "buy_part",
      fields: {
        ...emptyOperationFields(),
        partReference: "SSR-40LA",
        title: "Recherche SSR-40LA",
        quantity: "3 unités",
      },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.resultRef.collection).toBe("wantedListings");

    const listings = await getWantedListings();
    const created = listings.find((l) => l.id === result.resultRef.id);
    expect(created?.category).toBe("piece");
    expect(created?.status).toBe("draft");
    expect(created?.buyerId).toBeTruthy();
    expect(created?.quantity).toBe("3 unités");
  });

  // Symétrique du test buy_part ci-dessus : une recherche de machine est
  // routée de la même façon vers les recherches publiées.
  it("buy_machine : crée une recherche de machine en brouillon, liée à l'acheteur, jamais publiée automatiquement", async () => {
    const op = makeOperation({
      kind: "buy_machine",
      fields: { ...emptyOperationFields(), title: "Recherche presse injection 120T", machineType: "presse à injection" },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.resultRef.collection).toBe("wantedListings");

    const listings = await getWantedListings();
    const created = listings.find((l) => l.id === result.resultRef.id);
    expect(created?.category).toBe("machine");
    expect(created?.status).toBe("draft");
    expect(created?.buyerId).toBeTruthy();
  });

  it("sell_part : la quantité extraite de la conversation est conservée sur la pièce créée", async () => {
    const op = makeOperation({
      kind: "sell_part",
      fields: { ...emptyOperationFields(), partReference: "SSR-40LA", quantity: "5 pièces" },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parts = await getParts();
    const created = parts.find((p) => p.id === result.resultRef.id);
    expect(created?.quantity).toBe("5 pièces");
  });

  it("sell_part sans quantité renseignée : quantity reste null, jamais une valeur inventée", async () => {
    const op = makeOperation({
      kind: "sell_part",
      fields: { ...emptyOperationFields(), partReference: "SSR-40LA" },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parts = await getParts();
    const created = parts.find((p) => p.id === result.resultRef.id);
    expect(created?.quantity).toBeNull();
  });

  // Location (vente/location) : une machine/pièce peut être proposée en
  // location, pas seulement à la vente — jamais mélangée silencieusement
  // (voir ListingActivity, lib/types.ts).
  describe("activity (vente/location)", () => {
    it("sell_machine avec activity 'location' : la machine créée est marquée en location", async () => {
      const op = makeOperation({
        kind: "sell_machine",
        fields: {
          ...emptyOperationFields(),
          brand: "Haitian",
          model: "MA1200",
          tonnage: "120",
          location: "Alger",
          activity: "location",
        },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const machines = await getMachines();
      const created = machines.find((m) => m.id === result.resultRef.id);
      expect(created?.activity).toBe("location");
    });

    it("sell_machine sans activity précisée : retombe sur 'vente' (le cas par défaut), jamais deviné à tort", async () => {
      const op = makeOperation({
        kind: "sell_machine",
        fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200", tonnage: "120", location: "Alger" },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const machines = await getMachines();
      const created = machines.find((m) => m.id === result.resultRef.id);
      expect(created?.activity).toBe("vente");
    });

    it("sell_part avec activity 'location' : la pièce créée est marquée en location", async () => {
      const op = makeOperation({
        kind: "sell_part",
        fields: { ...emptyOperationFields(), partReference: "SSR-40LA", activity: "location" },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const parts = await getParts();
      const created = parts.find((p) => p.id === result.resultRef.id);
      expect(created?.activity).toBe("location");
    });

    it("buy_machine avec activity 'location' : la recherche créée est marquée en location", async () => {
      const op = makeOperation({
        kind: "buy_machine",
        fields: { ...emptyOperationFields(), title: "Recherche presse à louer", activity: "location" },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const listings = await getWantedListings();
      const created = listings.find((l) => l.id === result.resultRef.id);
      expect(created?.activity).toBe("location");
    });
  });

  // Scénario 4 : un client déjà connu (même numéro WhatsApp) ne doit jamais
  // créer un deuxième contact — un seul SellerProfile par numéro normalisé,
  // réutilisé entre deux opérations différentes.
  it("un même numéro de contact est réutilisé entre deux opérations distinctes (jamais dupliqué)", async () => {
    const first = makeOperation({
      id: "op-1",
      contactPhone: "0654486224",
      kind: "sell_machine",
      fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200", tonnage: "120", location: "Alger" },
    });
    const second = makeOperation({
      id: "op-2",
      contactPhone: "0654486224",
      kind: "sell_part",
      fields: { ...emptyOperationFields(), partReference: "SSR-40LA" },
    });

    await createFromOperation(first);
    await createFromOperation(second);

    const sellers = await getSellers();
    const matching = sellers.filter((s) => s.phone.replace(/\D/g, "") === "0654486224".replace(/\D/g, ""));
    expect(matching).toHaveLength(1);
  });

  // Scénario 6 : informations incomplètes — aucune donnée inventée, aucune
  // création réelle, l'erreur précise ce qui manque.
  it("sell_machine incomplet (pas de tonnage ni de localisation) : rejeté sans rien créer ni inventer", async () => {
    const op = makeOperation({
      kind: "sell_machine",
      fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" },
    });
    const before = await getMachines();

    const result = await createFromOperation(op);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    const fieldsWithErrors = result.errors.map((e) => e.field);
    expect(fieldsWithErrors).toContain("tonnage");
    expect(fieldsWithErrors).toContain("location");

    const after = await getMachines();
    expect(after).toHaveLength(before.length);
  });

  it("service : crée un lead de type service à partir de issueDescription", async () => {
    const op = makeOperation({
      kind: "service",
      fields: { ...emptyOperationFields(), issueDescription: "La presse ne chauffe plus" },
    });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const leads = await getLeads();
    const created = leads.find((l) => l.id === result.resultRef.id);
    expect(created?.type).toBe("service");
    expect(created?.data.sourceConversationId).toBe("conv-1");
  });

  it("other sans description : rejeté plutôt que de créer un lead vide", async () => {
    const op = makeOperation({ kind: "other", fields: { ...emptyOperationFields() } });
    const result = await createFromOperation(op);
    expect(result.ok).toBe(false);
  });

  // Nouvelle catégorie "Terrains et locaux industriels" : un bien proposé à
  // la vente est routé vers le catalogue immobilier, jamais mélangé avec
  // Machines/Pièces, et jamais publié automatiquement (statut "pending").
  describe("real_estate (terrains et locaux industriels)", () => {
    it("vente : crée un bien immobilier en attente de validation, lié au propriétaire", async () => {
      const op = makeOperation({
        kind: "real_estate",
        contactPhone: "0661112233",
        contactName: "Mourad",
        fields: {
          ...emptyOperationFields(),
          propertyKind: "hangar",
          activity: "vente",
          title: "Hangar 800m² zone industrielle",
          location: "Alger",
          surface: "800",
          price: "15000000",
        },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.resultRef.collection).toBe("realEstate");

      const listings = await getRealEstateListings();
      const created = listings.find((l) => l.id === result.resultRef.id);
      expect(created?.kind).toBe("hangar");
      expect(created?.activity).toBe("vente");
      expect(created?.status).toBe("pending");
      expect(created?.ownerId).toBeTruthy();
      expect(created?.sourceConversationId).toBe("conv-1");
    });

    it("location : crée un bien immobilier avec l'activité 'location' conservée telle quelle", async () => {
      const op = makeOperation({
        kind: "real_estate",
        fields: {
          ...emptyOperationFields(),
          propertyKind: "local",
          activity: "location",
          title: "Local commercial",
          location: "Oran",
          price: "80000",
        },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const listings = await getRealEstateListings();
      const created = listings.find((l) => l.id === result.resultRef.id);
      expect(created?.activity).toBe("location");
    });

    it("activité non précisée (vente ou location) : rejeté sans rien créer ni deviner", async () => {
      const op = makeOperation({
        kind: "real_estate",
        fields: {
          ...emptyOperationFields(),
          propertyKind: "terrain",
          activity: "non precise",
          location: "Blida",
        },
      });
      const before = await getRealEstateListings();
      const result = await createFromOperation(op);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.errors.map((e) => e.field)).toContain("activity");

      const after = await getRealEstateListings();
      expect(after).toHaveLength(before.length);
    });

    it("type de bien non reconnu par l'IA : retombe sur 'autre' plutôt que d'échouer", async () => {
      const op = makeOperation({
        kind: "real_estate",
        fields: {
          ...emptyOperationFields(),
          propertyKind: "silo agricole", // valeur libre, hors de l'enum RealEstateKind
          activity: "vente",
          title: "Silo à vendre",
          location: "Sétif",
        },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const listings = await getRealEstateListings();
      const created = listings.find((l) => l.id === result.resultRef.id);
      expect(created?.kind).toBe("autre");
    });

    // Un même numéro de contact vendeur d'une machine ET propriétaire d'un
    // terrain reste UN SEUL contact (findOrCreateSeller), jamais dupliqué —
    // les biens immobiliers ne créent jamais un contact parallèle.
    it("un vendeur de machine qui propose aussi un terrain reste le même contact", async () => {
      const machineOp = makeOperation({
        id: "op-machine",
        kind: "sell_machine",
        contactPhone: "0770001122",
        fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200", tonnage: "120", location: "Alger" },
      });
      const realEstateOp = makeOperation({
        id: "op-terrain",
        kind: "real_estate",
        contactPhone: "0770001122",
        fields: {
          ...emptyOperationFields(),
          propertyKind: "terrain",
          activity: "vente",
          title: "Terrain industriel",
          location: "Alger",
        },
      });

      await createFromOperation(machineOp);
      await createFromOperation(realEstateOp);

      const sellers = await getSellers();
      const matching = sellers.filter((s) => s.phone.replace(/\D/g, "") === "0770001122");
      expect(matching).toHaveLength(1);
    });
  });

  // Symétrique de buy_machine/buy_part : un client qui CHERCHE un bien (et
  // ne le possède pas) est routé vers les recherches publiées, catégorie
  // "immobilier" — jamais vers le catalogue des biens proposés à la vente.
  describe("buy_real_estate (recherche de bien immobilier)", () => {
    it("crée une recherche immobilière en brouillon, liée à l'acheteur, jamais publiée automatiquement", async () => {
      const op = makeOperation({
        kind: "buy_real_estate",
        contactPhone: "0661998877",
        contactName: "Yacine",
        fields: {
          ...emptyOperationFields(),
          title: "Recherche hangar 500m² Oran",
          propertyKind: "hangar",
          activity: "location",
          surface: "500",
          location: "Oran",
        },
      });
      const result = await createFromOperation(op);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.resultRef.collection).toBe("wantedListings");

      const listings = await getWantedListings();
      const created = listings.find((l) => l.id === result.resultRef.id);
      expect(created?.category).toBe("immobilier");
      expect(created?.status).toBe("draft");
      expect(created?.buyerId).toBeTruthy();
    });

    it("jamais mélangée avec les biens proposés à la vente (real_estate)", async () => {
      const buyOp = makeOperation({
        kind: "buy_real_estate",
        contactPhone: "0661998877",
        fields: { ...emptyOperationFields(), title: "Recherche local Alger", propertyKind: "local", location: "Alger" },
      });
      const result = await createFromOperation(buyOp);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const realEstateListings = await getRealEstateListings();
      expect(realEstateListings).toHaveLength(0);
    });
  });
});

describe("findPossibleDuplicate", () => {
  it("détecte une machine déjà créée par le même contact avec la même marque/modèle", async () => {
    const op = makeOperation({
      kind: "sell_machine",
      contactPhone: "0777168962",
      fields: { ...emptyOperationFields(), brand: "Haitian", model: "MA1200", tonnage: "120", location: "Oran" },
    });
    const created = await createFromOperation(op);
    expect(created.ok).toBe(true);

    const duplicate = await findPossibleDuplicate(
      "sell_machine" as OperationKind,
      "0777168962",
      { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" }
    );
    expect(duplicate).not.toBeNull();
    expect(duplicate?.collection).toBe("machines");
  });

  it("ne signale aucun doublon pour un numéro sans historique", async () => {
    const duplicate = await findPossibleDuplicate(
      "sell_machine" as OperationKind,
      "0600000000",
      { ...emptyOperationFields(), brand: "Haitian", model: "MA1200" }
    );
    expect(duplicate).toBeNull();
  });

  it("détecte un bien immobilier déjà proposé par le même propriétaire et du même type", async () => {
    const op = makeOperation({
      kind: "real_estate",
      contactPhone: "0661112233",
      fields: {
        ...emptyOperationFields(),
        propertyKind: "hangar",
        activity: "vente",
        title: "Hangar 800m²",
        location: "Alger",
      },
    });
    const created = await createFromOperation(op);
    expect(created.ok).toBe(true);

    const duplicate = await findPossibleDuplicate("real_estate" as OperationKind, "0661112233", {
      ...emptyOperationFields(),
      propertyKind: "hangar",
    });
    expect(duplicate).not.toBeNull();
    expect(duplicate?.collection).toBe("realEstate");
  });

  it("détecte une recherche immobilière déjà créée par le même acheteur (buy_real_estate)", async () => {
    const op = makeOperation({
      kind: "buy_real_estate",
      contactPhone: "0661998877",
      fields: { ...emptyOperationFields(), title: "Recherche hangar Oran", propertyKind: "hangar", location: "Oran" },
    });
    const created = await createFromOperation(op);
    expect(created.ok).toBe(true);

    const duplicate = await findPossibleDuplicate("buy_real_estate" as OperationKind, "0661998877", {
      ...emptyOperationFields(),
      title: "Recherche hangar Oran",
    });
    expect(duplicate).not.toBeNull();
    expect(duplicate?.collection).toBe("wantedListings");
  });
});
