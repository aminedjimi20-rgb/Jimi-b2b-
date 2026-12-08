import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { wasAlreadyProcessed, markProcessed } from "@/lib/webhookDedup";

const DATA_DIR = path.join(os.tmpdir(), "jimi-webhook-dedup");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

describe("webhookDedup", () => {
  it("un message jamais vu n'est pas considéré comme déjà traité", async () => {
    expect(await wasAlreadyProcessed("wamid.NEW")).toBe(false);
  });

  it("marque un message comme traité, puis le détecte comme tel ensuite", async () => {
    await markProcessed("wamid.ABC123");
    expect(await wasAlreadyProcessed("wamid.ABC123")).toBe(true);
  });

  it("ne confond pas deux ids de message différents", async () => {
    await markProcessed("wamid.ONE");
    expect(await wasAlreadyProcessed("wamid.TWO")).toBe(false);
  });

  it("marquer deux fois le même id ne lève aucune erreur", async () => {
    await markProcessed("wamid.DUP");
    await expect(markProcessed("wamid.DUP")).resolves.toBeUndefined();
    expect(await wasAlreadyProcessed("wamid.DUP")).toBe(true);
  });
});
