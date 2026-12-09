import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { getPublicParts } from "@/lib/data";
import { addRuntimePart } from "@/lib/partsStore";

const DATA_DIR = path.join(os.tmpdir(), "jimi-parts-store");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

describe("getPublicParts", () => {
  // Même règle de visibilité que pour les machines (isPublic() ci-dessus
  // dans lib/data.ts) : published/reserved/sold restent réelles et visibles
  // publiquement (juste plus achetables), draft/archived restent masquées.
  it("inclut published/reserved/sold, exclut draft/archived", async () => {
    const statuses = ["draft", "published", "reserved", "sold", "archived"] as const;
    for (const status of statuses) {
      await addRuntimePart({
        category: "electrique",
        name: `Pièce ${status}`,
        reference: `REF-${status}`,
        condition: "occasion",
        description: "",
        price: null,
        priceOnRequest: true,
        photos: [],
        status,
      });
    }

    const publicParts = await getPublicParts();
    const visibleStatuses = publicParts.filter((p) => p.reference.startsWith("REF-")).map((p) => p.reference);

    expect(visibleStatuses).toContain("REF-published");
    expect(visibleStatuses).toContain("REF-reserved");
    expect(visibleStatuses).toContain("REF-sold");
    expect(visibleStatuses).not.toContain("REF-draft");
    expect(visibleStatuses).not.toContain("REF-archived");
  });
});
