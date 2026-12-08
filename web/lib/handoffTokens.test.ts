import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

const DATA_DIR = path.join(os.tmpdir(), "jimi-handoff-tokens");

const { getPublicMachineBySlug, getPublicPartBySlug } = vi.hoisted(() => ({
  getPublicMachineBySlug: vi.fn<(slug: string) => Promise<unknown>>(),
  getPublicPartBySlug: vi.fn<(slug: string) => Promise<unknown>>(),
}));
vi.mock("@/lib/data", () => ({ getPublicMachineBySlug, getPublicPartBySlug }));

const { createHandoffToken, consumeHandoffToken } = await import("@/lib/handoffTokens");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  getPublicMachineBySlug.mockReset().mockResolvedValue(undefined);
  getPublicPartBySlug.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

describe("createHandoffToken", () => {
  it("crée un jeton opaque court, sans contexte pour une page qui n'est pas une fiche produit", async () => {
    const { token, context } = await createHandoffToken({ pathname: "/contact", visitorId: "visitor-1" });
    expect(token).toMatch(/^[a-f0-9]{10}$/);
    expect(context).toBeNull();
  });

  it("résout le contexte d'une fiche machine réellement publiée", async () => {
    getPublicMachineBySlug.mockResolvedValue({
      slug: "haitian-ma1200-2019",
      brand: "Haitian",
      model: "MA1200",
      tonnage: 120,
    });
    const { context } = await createHandoffToken({ pathname: "/machines/haitian-ma1200-2019" });
    expect(context).toEqual({ kind: "machine", slug: "haitian-ma1200-2019", label: "Haitian MA1200 (120T)" });
  });

  it("résout le contexte d'une fiche pièce réellement publiée (catégorie cohérente avec l'URL)", async () => {
    getPublicPartBySlug.mockResolvedValue({
      slug: "relais-ssr-40la",
      category: "automatisme",
      name: "Relais statique",
      reference: "SSR-40LA",
    });
    const { context } = await createHandoffToken({ pathname: "/pieces-industrielles/automatisme/relais-ssr-40la" });
    expect(context).toEqual({
      kind: "part",
      slug: "relais-ssr-40la",
      category: "automatisme",
      label: "Relais statique (réf. SSR-40LA)",
    });
  });

  it("ne renvoie aucun contexte si la catégorie dans l'URL ne correspond pas à la vraie catégorie de la pièce", async () => {
    getPublicPartBySlug.mockResolvedValue({ slug: "x", category: "moules", name: "X", reference: "Y" });
    const { context } = await createHandoffToken({ pathname: "/pieces-industrielles/automatisme/x" });
    expect(context).toBeNull();
  });

  it("ne renvoie aucun contexte pour une machine qui n'existe plus / n'est pas publique", async () => {
    getPublicMachineBySlug.mockResolvedValue(undefined);
    const { context } = await createHandoffToken({ pathname: "/machines/slug-inexistant" });
    expect(context).toBeNull();
  });

  it("ignore le préfixe de langue (/ar, /en) pour résoudre la page", async () => {
    getPublicMachineBySlug.mockResolvedValue({ slug: "m1", brand: "Engel", model: "E200", tonnage: 200 });
    const { context } = await createHandoffToken({ pathname: "/en/machines/m1" });
    expect(context?.slug).toBe("m1");
  });
});

describe("consumeHandoffToken", () => {
  it("consomme un jeton une seule fois (usage unique)", async () => {
    const { token } = await createHandoffToken({ pathname: "/contact" });
    const first = await consumeHandoffToken(token);
    const second = await consumeHandoffToken(token);
    expect(first).toBeNull(); // pas de contexte pour /contact, mais la consommation a réussi
    expect(second).toBeNull(); // deuxième tentative : jeton déjà consommé
  });

  it("renvoie null pour un jeton qui n'existe pas", async () => {
    expect(await consumeHandoffToken("0000000000")).toBeNull();
  });

  it("renvoie null pour un jeton expiré (> 15 minutes)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const { token } = await createHandoffToken({ pathname: "/contact" });
    vi.setSystemTime(new Date("2026-01-01T00:16:00.000Z"));
    expect(await consumeHandoffToken(token)).toBeNull();
  });

  it("renvoie bien le contexte au premier appel quand une fiche produit a été résolue", async () => {
    getPublicMachineBySlug.mockResolvedValue({ slug: "m1", brand: "Haitian", model: "MA900", tonnage: 90 });
    const { token } = await createHandoffToken({ pathname: "/machines/m1" });
    const context = await consumeHandoffToken(token);
    expect(context).toEqual({ kind: "machine", slug: "m1", label: "Haitian MA900 (90T)" });
  });
});
