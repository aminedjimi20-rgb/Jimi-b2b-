import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { getLeads, addLead, updateLeadStatus, deleteLead, LEAD_STATUSES } from "@/lib/leads";

const DATA_DIR = path.join(os.tmpdir(), "jimi-leads");

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
});

describe("leads", () => {
  it("une nouvelle demande démarre toujours au statut 'new'", async () => {
    const lead = await addLead("contact", { name: "Karim", phone: "0661112233" });
    expect(lead.status).toBe("new");
  });

  it("expose les 5 statuts du cycle de vie (nouvelle/acceptée/en cours/clôturée/refusée-archivée)", () => {
    expect(LEAD_STATUSES).toEqual(["new", "accepted", "in_progress", "closed", "refused_archived"]);
  });

  it("un changement de statut conserve toutes les informations client (data inchangée)", async () => {
    const lead = await addLead("buy", { name: "Yasmine", phone: "0770001122", wilaya: "Oran" });

    await updateLeadStatus(lead.id, "accepted");
    let leads = await getLeads();
    let found = leads.find((l) => l.id === lead.id);
    expect(found?.status).toBe("accepted");
    expect(found?.data).toEqual(lead.data);

    await updateLeadStatus(lead.id, "in_progress");
    leads = await getLeads();
    found = leads.find((l) => l.id === lead.id);
    expect(found?.status).toBe("in_progress");
    expect(found?.data).toEqual(lead.data);
  });

  // Le statut "refusée/archivée" remplace la suppression définitive : la
  // demande reste lisible et son contact n'est jamais perdu.
  it("le statut 'refused_archived' n'efface jamais la demande ni ses données", async () => {
    const lead = await addLead("service", { name: "Mourad", phone: "0661998877", issue: "Panne presse" });

    await updateLeadStatus(lead.id, "refused_archived");

    const leads = await getLeads();
    const found = leads.find((l) => l.id === lead.id);
    expect(found).toBeDefined();
    expect(found?.status).toBe("refused_archived");
    expect(found?.data.name).toBe("Mourad");
    expect(found?.data.phone).toBe("0661998877");
  });

  it("une demande archivée peut être restaurée à tout moment vers un autre statut", async () => {
    const lead = await addLead("contact", { name: "Sami", phone: "0661223344" });
    await updateLeadStatus(lead.id, "refused_archived");
    await updateLeadStatus(lead.id, "in_progress");

    const leads = await getLeads();
    const found = leads.find((l) => l.id === lead.id);
    expect(found?.status).toBe("in_progress");
  });

  it("deleteLead reste disponible pour un nettoyage explicite mais n'est jamais appelé par le flux normal (archivage)", async () => {
    const lead = await addLead("contact", { name: "Test", phone: "0600000000" });
    await deleteLead(lead.id);
    const leads = await getLeads();
    expect(leads.find((l) => l.id === lead.id)).toBeUndefined();
  });
});
