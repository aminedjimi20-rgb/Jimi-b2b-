"use client";

import { useEffect, useState } from "react";
import { LeadsTab } from "./LeadsTab";
import { MachinesTab } from "./MachinesTab";
import { PendingListingsTab } from "./PendingListingsTab";
import { SellersTab } from "./SellersTab";
import { BuyersTab } from "./BuyersTab";
import { MachineLeadsTab } from "./MachineLeadsTab";
import { PartsTab } from "./PartsTab";
import { ProjectsTab } from "./ProjectsTab";
import { TestimonialsTab } from "./TestimonialsTab";
import { ArticlesTab } from "./ArticlesTab";
import { ContactNotesTab } from "./ContactNotesTab";
import { WantedListingsTab } from "./WantedListingsTab";
import { SettingsTab } from "./SettingsTab";
import { AiTesterTab } from "./AiTesterTab";
import { ConversationsTab } from "./ConversationsTab";
import { FinanceTab } from "./FinanceTab";
import { RealEstateTab } from "./RealEstateTab";
import { AdminAlertStatusBanner } from "./AdminAlertStatusBanner";
import type { Lead } from "@/lib/leads";
import type { Machine, Part, Project, Testimonial } from "@/lib/types";
import type { RawArticle } from "@/lib/data";
import type { SellerProfile } from "@/lib/sellers";
import type { BuyerProfile } from "@/lib/buyers";
import type { MachineLead } from "@/lib/machineLeads";
import type { ServiceVideos } from "@/lib/serviceVideos";
import type { BusinessInfo } from "@/lib/businessInfoStore";
import type { ContactNote } from "@/lib/contactNotesStore";
import type { PartnerLogo } from "@/lib/partnerLogosStore";
import type { HomeVideo } from "@/lib/homeVideoStore";
import type { HomeGuideVideos } from "@/lib/homeGuideVideoStore";
import type { WantedListing } from "@/lib/wantedListingsStore";
import type { RealEstateListing } from "@/lib/realEstateStore";
import {
  Inbox,
  Factory,
  Settings2,
  ClipboardCheck,
  Users,
  UserSquare2,
  Handshake,
  Cog,
  ClipboardList,
  Quote,
  Bot,
  MessageCircle,
  Newspaper,
  NotebookPen,
  Megaphone,
  Wallet,
  Warehouse,
} from "lucide-react";

type Tab =
  | "leads"
  | "pending"
  | "machines"
  | "parts"
  | "projects"
  | "articles"
  | "testimonials"
  | "sellers"
  | "buyers"
  | "machineLeads"
  | "conversations"
  | "contactNotes"
  | "wantedListings"
  | "realEstate"
  | "finance"
  | "aiTester"
  | "settings";

const TAB_KEYS: Tab[] = [
  "leads",
  "pending",
  "machines",
  "parts",
  "projects",
  "articles",
  "testimonials",
  "sellers",
  "buyers",
  "machineLeads",
  "conversations",
  "contactNotes",
  "wantedListings",
  "realEstate",
  "finance",
  "aiTester",
  "settings",
];

/** Lien profond depuis une alerte WhatsApp admin
 *  (ex. /admin/dashboard?tab=conversations&id=...) : ouvre directement le
 *  bon onglet, et l'id visé (si fourni) au composant concerné. Lu une
 *  seule fois au montage — changer d'onglet ensuite est un choix de
 *  l'admin, pas quelque chose que l'URL doit reposer. */
type RelatedCollection = "machines" | "parts" | "realEstate";
const VALID_RELATED_COLLECTIONS: RelatedCollection[] = ["machines", "parts", "realEstate"];

function readDeepLinkFromUrl(): {
  tab: Tab | null;
  id: string | null;
  phone: string | null;
  relatedCollection: RelatedCollection | null;
  relatedId: string | null;
  reference: string | null;
} {
  if (typeof window === "undefined") {
    return { tab: null, id: null, phone: null, relatedCollection: null, relatedId: null, reference: null };
  }
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get("tab");
  const tab = TAB_KEYS.includes(tabParam as Tab) ? (tabParam as Tab) : null;
  const relatedCollectionParam = params.get("relatedCollection");
  const relatedCollection = VALID_RELATED_COLLECTIONS.includes(relatedCollectionParam as RelatedCollection)
    ? (relatedCollectionParam as RelatedCollection)
    : null;
  return {
    tab,
    id: params.get("id"),
    phone: params.get("phone"),
    relatedCollection,
    relatedId: params.get("relatedId"),
    reference: params.get("reference"),
  };
}

export function AdminDashboard({
  initialLeads,
  initialMachines,
  initialSellers,
  initialBuyers,
  initialMachineLeads,
  initialParts,
  initialProjects,
  initialArticles,
  initialTestimonials,
  initialServiceVideos,
  initialBusinessInfo,
  initialContactNotes,
  initialPartnerLogos,
  initialWantedListings,
  initialRealEstate,
  initialHomeVideo,
  initialHomeGuideVideos,
  usingDefaultPassword,
}: {
  initialLeads: Lead[];
  initialMachines: Machine[];
  initialSellers: SellerProfile[];
  initialBuyers: BuyerProfile[];
  initialMachineLeads: MachineLead[];
  initialParts: Part[];
  initialProjects: Project[];
  initialArticles: RawArticle[];
  initialTestimonials: Testimonial[];
  initialServiceVideos: ServiceVideos;
  initialBusinessInfo: BusinessInfo;
  initialContactNotes: ContactNote[];
  initialPartnerLogos: PartnerLogo[];
  initialWantedListings: WantedListing[];
  initialRealEstate: RealEstateListing[];
  initialHomeVideo: HomeVideo;
  initialHomeGuideVideos: HomeGuideVideos;
  usingDefaultPassword: boolean;
}) {
  // Jamais lu depuis window.location.search au premier rendu : `window` est
  // indéfini côté serveur, donc un état initial qui en dépendrait rendrait
  // "leads" côté serveur puis un autre onglet côté client — une
  // incohérence d'hydratation React (le rendu serveur est alors rejeté et
  // reconstruit, avec un contenu qui apparaît après un délai variable). Le
  // premier rendu (serveur ET client) reste donc toujours "leads"/null, et
  // un effet (jamais exécuté côté serveur) applique le lien profond juste
  // après le montage.
  const [tab, setTab] = useState<Tab>("leads");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusPhone, setFocusPhone] = useState<string | null>(null);
  const [relatedCollection, setRelatedCollection] = useState<RelatedCollection | null>(null);
  const [relatedId, setRelatedId] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);

  useEffect(() => {
    // Lecture de l'URL faite une seule fois, après le montage (jamais côté
    // serveur) — voir le commentaire sur readDeepLinkFromUrl ci-dessus.
    const deepLink = readDeepLinkFromUrl();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (deepLink.tab) setTab(deepLink.tab);
    setFocusId(deepLink.id);
    setFocusPhone(deepLink.phone);
    setRelatedCollection(deepLink.relatedCollection);
    setRelatedId(deepLink.relatedId);
    setReference(deepLink.reference);
  }, []);

  const pendingMachines = initialMachines.filter((m) => m.status === "pending" || m.status === "draft");
  const pendingTestimonials = initialTestimonials.filter((t) => t.status === "pending");

  const tabs: { key: Tab; label: string; icon: typeof Inbox; count?: number }[] = [
    { key: "leads", label: "Demandes reçues", icon: Inbox, count: initialLeads.length },
    { key: "pending", label: "Annonces à valider", icon: ClipboardCheck, count: pendingMachines.length },
    { key: "machineLeads", label: "Leads", icon: Handshake, count: initialMachineLeads.length },
    { key: "conversations", label: "Conversations", icon: MessageCircle },
    { key: "machines", label: "Machines", icon: Factory, count: initialMachines.length },
    { key: "parts", label: "Pièces", icon: Cog, count: initialParts.length },
    { key: "projects", label: "Réalisations", icon: ClipboardList, count: initialProjects.length },
    { key: "articles", label: "Articles / Conseils", icon: Newspaper, count: initialArticles.length },
    { key: "testimonials", label: "Témoignages", icon: Quote, count: pendingTestimonials.length },
    { key: "sellers", label: "Vendeurs", icon: UserSquare2, count: initialSellers.length },
    { key: "buyers", label: "Acheteurs", icon: Users, count: initialBuyers.length },
    { key: "contactNotes", label: "Notes clients/prospects", icon: NotebookPen, count: initialContactNotes.length },
    { key: "wantedListings", label: "Recherches publiées", icon: Megaphone, count: initialWantedListings.length },
    { key: "realEstate", label: "Immobilier", icon: Warehouse, count: initialRealEstate.length },
    { key: "finance", label: "Finances", icon: Wallet },
    { key: "aiTester", label: "Assistant IA", icon: Bot },
    { key: "settings", label: "Paramètres", icon: Settings2 },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <AdminAlertStatusBanner />
      <div className="mb-6 flex gap-2 overflow-x-auto">
        {tabs.map(({ key, label, icon: Icon, count }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
              tab === key
                ? "bg-[var(--color-ink)] text-white"
                : "bg-white text-[var(--color-text)] ring-1 ring-[var(--color-border)] hover:ring-[var(--color-accent)]"
            }`}
          >
            <Icon size={15} />
            {label}
            {typeof count === "number" && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs ${
                  tab === key ? "bg-white/20" : "bg-[var(--color-surface-2)]"
                }`}
              >
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "leads" && <LeadsTab initialLeads={initialLeads} focusId={focusId} />}
      {tab === "pending" && (
        <PendingListingsTab initialMachines={pendingMachines} sellers={initialSellers} focusId={focusId} />
      )}
      {tab === "machineLeads" && (
        <MachineLeadsTab
          initialLeads={initialMachineLeads}
          sellers={initialSellers}
          buyers={initialBuyers}
          focusId={focusId}
        />
      )}
      {tab === "machines" && <MachinesTab initialMachines={initialMachines} sellers={initialSellers} />}
      {tab === "parts" && <PartsTab initialParts={initialParts} sellers={initialSellers} />}
      {tab === "projects" && <ProjectsTab initialProjects={initialProjects} />}
      {tab === "articles" && <ArticlesTab initialArticles={initialArticles} />}
      {tab === "testimonials" && <TestimonialsTab initialTestimonials={initialTestimonials} />}
      {tab === "sellers" && (
        <SellersTab
          initialSellers={initialSellers}
          machines={initialMachines}
          parts={initialParts}
          realEstate={initialRealEstate}
          buyers={initialBuyers}
          focusId={focusId}
        />
      )}
      {tab === "buyers" && (
        <BuyersTab
          initialBuyers={initialBuyers}
          leads={initialMachineLeads}
          wantedListings={initialWantedListings}
          sellers={initialSellers}
          focusId={focusId}
        />
      )}
      {tab === "contactNotes" && <ContactNotesTab initialNotes={initialContactNotes} />}
      {tab === "wantedListings" && (
        <WantedListingsTab initialListings={initialWantedListings} buyers={initialBuyers} />
      )}
      {tab === "realEstate" && <RealEstateTab initialListings={initialRealEstate} sellers={initialSellers} />}
      {tab === "conversations" && <ConversationsTab initialSelectedId={focusId} initialPhoneSearch={focusPhone} />}
      {tab === "finance" && (
        <FinanceTab initialRelatedCollection={relatedCollection} initialRelatedId={relatedId} initialReference={reference} />
      )}
      {tab === "aiTester" && <AiTesterTab />}
      {tab === "settings" && (
        <SettingsTab
          usingDefaultPassword={usingDefaultPassword}
          initialServiceVideos={initialServiceVideos}
          initialBusinessInfo={initialBusinessInfo}
          initialPartnerLogos={initialPartnerLogos}
          initialHomeVideo={initialHomeVideo}
          initialHomeGuideVideos={initialHomeGuideVideos}
        />
      )}
    </div>
  );
}
