"use client";

import { useEffect, useMemo, useRef, useState, FormEvent } from "react";
import type {
  Conversation,
  ConversationMessage,
  ConversationStatus,
  LeadScoreLevel,
  QualificationData,
} from "@/lib/types";
import type { CommercialOperation, ConversionStatus } from "@/lib/commercialOperations";
import { CommercialOperationCard } from "@/components/admin/CommercialOperationCard";
import {
  Bot,
  User,
  Flame,
  MessageCircle,
  PhoneOutgoing,
  Pause,
  Play,
  CheckCircle2,
  Sparkles,
  Loader2,
  Search,
  X,
} from "lucide-react";

/** Conversation enrichie côté API (GET /api/admin/conversations) de
 *  l'indicateur de conversion — jamais stocké sur la Conversation elle-même,
 *  voir lib/commercialOperations.ts computeConversionStatus(). */
type ConversationWithStatus = Conversation & { conversionStatus?: ConversionStatus };

const CONVERSION_STATUS_LABELS: Record<ConversionStatus, string> = {
  not_processed: "Non traitée",
  extracted: "Informations extraites",
  pending_review: "Opérations à valider",
  partially_converted: "Partiellement convertie",
  converted: "Convertie",
};

const CONVERSION_STATUS_STYLES: Record<ConversionStatus, string> = {
  not_processed: "bg-slate-100 text-slate-500 ring-1 ring-slate-200",
  extracted: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  pending_review: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  partially_converted: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
  converted: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
};

const POLL_INTERVAL_MS = 5000;

const SCORE_STYLES: Record<LeadScoreLevel, string> = {
  HOT: "bg-red-50 text-red-700 ring-1 ring-red-200",
  WARM: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  COLD: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
};

const STATUS_LABELS: Record<ConversationStatus, string> = {
  AI_ACTIVE: "IA active",
  HUMAN_REQUIRED: "Humain requis",
  HUMAN_ACTIVE: "Prise en main",
  CLOSED: "Traité",
};

const STATUS_STYLES: Record<ConversationStatus, string> = {
  AI_ACTIVE: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  HUMAN_REQUIRED: "bg-red-50 text-red-700 ring-1 ring-red-200",
  HUMAN_ACTIVE: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  CLOSED: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
};

const QUALIFICATION_LABELS: Record<keyof QualificationData, string> = {
  machineType: "Type de machine",
  productToManufacture: "Produit à fabriquer",
  desiredCapacity: "Capacité souhaitée",
  budget: "Budget",
  condition: "Neuf / occasion",
  partReference: "Référence pièce",
  partBrand: "Marque",
  machineModel: "Modèle machine",
  quantity: "Quantité",
  issueDescription: "Panne / problème",
  location: "Localisation",
  timeline: "Délai",
  phone: "Téléphone",
  urgent: "Urgent",
  photosReceived: "Photo reçue",
  quoteRequested: "Devis demandé",
  requestedTonnage: "Tonnage demandé",
  detectedTonnageFromPhoto: "Tonnage détecté (photo)",
};

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  return `il y a ${d} j`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

const CHANNEL_LABELS: Record<Conversation["channel"], string> = {
  whatsapp: "WhatsApp",
  web: "Site web",
  test: "Test",
};

export function ConversationsTab({
  initialSelectedId = null,
  initialPhoneSearch = null,
}: {
  initialSelectedId?: string | null;
  /** Lien profond depuis une fiche vendeur/acheteur (?tab=conversations&phone=...)
   *  — pré-remplit la recherche pour retrouver tout l'historique de conversation
   *  de ce contact, plutôt que de forcer l'admin à le retaper. */
  initialPhoneSearch?: string | null;
}) {
  const [conversations, setConversations] = useState<ConversationWithStatus[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const appliedDeepLinkRef = useRef(!initialSelectedId);
  const [statusFilter, setStatusFilter] = useState<ConversationStatus | "all">("all");
  const [search, setSearch] = useState(initialPhoneSearch ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [actionPending, setActionPending] = useState(false);
  const [operations, setOperations] = useState<CommercialOperation[]>([]);
  const [loadingOperations, setLoadingOperations] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  async function fetchConversations(silent = false) {
    try {
      const res = await fetch("/api/admin/conversations");
      const json = await res.json();
      if (res.ok) {
        setConversations(json.conversations as ConversationWithStatus[]);
        setError(null);
      } else if (!silent) {
        setError(json.error || "Erreur inconnue.");
      }
    } catch {
      if (!silent) setError("Impossible de contacter le serveur.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Data fetching on mount + polling refresh — the textbook effect use case
    // (https://react.dev/learn/you-might-not-need-an-effect#fetching-data),
    // flagged as a false positive by this experimental compiler diagnostic
    // because it traces setState calls through the awaited helper.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchConversations();
    const interval = setInterval(() => void fetchConversations(true), POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  const selected = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId]
  );

  // Lien profond depuis une notification admin (?tab=conversations&id=...) :
  // une fois la conversation visée chargée, on s'assure qu'elle est visible
  // (filtre "Toutes") et on scrolle la liste jusqu'à sa ligne — une seule
  // fois, pour ne pas reposer le filtre si l'admin le change ensuite.
  useEffect(() => {
    if (appliedDeepLinkRef.current || !initialSelectedId) return;
    if (!conversations.some((c) => c.id === initialSelectedId)) return;
    // Un seul ajustement de filtre, déclenché une fois par l'arrivée réseau
    // de la conversation visée (pas par un re-render) — appliedDeepLinkRef
    // empêche toute cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatusFilter("all");
    document.getElementById(`conversation-row-${initialSelectedId}`)?.scrollIntoView({ block: "center" });
    appliedDeepLinkRef.current = true;
  }, [initialSelectedId, conversations]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selected?.messages.length]);

  // Opérations commerciales déjà proposées/créées/ignorées pour la
  // conversation ouverte — rechargées à chaque changement de sélection.
  useEffect(() => {
    const id = selectedId;
    if (!id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOperations([]);
      return;
    }
    setLoadingOperations(true);
    setExtractError(null);
    void fetch(`/api/admin/commercial-operations?conversationId=${id}`)
      .then((res) => res.json())
      .then((json) => setOperations((json.operations as CommercialOperation[]) ?? []))
      .catch(() => setOperations([]))
      .finally(() => setLoadingOperations(false));
  }, [selectedId]);

  async function transformToOperations() {
    if (!selected || extracting) return;
    setExtracting(true);
    setExtractError(null);
    try {
      const res = await fetch(`/api/admin/conversations/${selected.id}/extract-operations`, { method: "POST" });
      const json = await res.json();
      if (res.ok) {
        setOperations(json.operations as CommercialOperation[]);
        void fetchConversations(true);
      } else if (json.error === "no_phone") {
        setExtractError("Cette conversation n'a pas de numéro WhatsApp associé.");
      } else {
        // Le détail technique (toujours sans secret, voir la route) aide
        // l'admin à comprendre sans avoir à consulter les logs serveur —
        // jamais un échec masqué par un message générique seul.
        setExtractError(
          typeof json.detail === "string" && json.detail
            ? `Échec de l'analyse de la conversation : ${json.detail}`
            : "Échec de l'analyse de la conversation."
        );
      }
    } catch {
      setExtractError("Impossible de contacter le serveur.");
    } finally {
      setExtracting(false);
    }
  }

  function handleOperationUpdated(updated: CommercialOperation) {
    setOperations((prev) => prev.map((op) => (op.id === updated.id ? updated : op)));
    void fetchConversations(true);
  }

  const filtered = useMemo(() => {
    let list = statusFilter === "all" ? conversations : conversations.filter((c) => c.status === statusFilter);
    const term = search.trim().toLowerCase();
    if (term) {
      const digits = term.replace(/\D/g, "");
      list = list.filter((c) => {
        if (c.customerName && c.customerName.toLowerCase().includes(term)) return true;
        if (digits && c.customerPhone && c.customerPhone.replace(/\D/g, "").includes(digits)) return true;
        return false;
      });
    }
    return list;
  }, [conversations, statusFilter, search]);

  async function changeStatus(status: ConversationStatus) {
    if (!selected || actionPending) return;
    setActionPending(true);
    try {
      const res = await fetch(`/api/admin/conversations/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (res.ok) {
        setConversations((prev) =>
          prev.map((c) => (c.id === selected.id ? { ...c, ...(json.conversation as Conversation) } : c))
        );
      }
    } finally {
      setActionPending(false);
    }
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (!selected || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const res = await fetch(`/api/admin/conversations/${selected.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: replyText.trim() }),
      });
      const json = await res.json();
      if (res.ok) {
        setConversations((prev) =>
          prev.map((c) => (c.id === selected.id ? { ...c, ...(json.conversation as Conversation) } : c))
        );
        setReplyText("");
      } else {
        setError(json.error === "send_failed" ? "Échec de l'envoi WhatsApp." : json.error || "Erreur inconnue.");
      }
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setSendingReply(false);
    }
  }

  const qualificationEntries = selected
    ? (Object.entries(selected.qualification) as [keyof QualificationData, unknown][]).filter(
        ([, v]) => v !== null && v !== undefined && v !== "" && v !== false && v !== "non precise"
      )
    : [];

  const filterCounts = useMemo(() => {
    const counts: Record<ConversationStatus, number> = {
      AI_ACTIVE: 0,
      HUMAN_REQUIRED: 0,
      HUMAN_ACTIVE: 0,
      CLOSED: 0,
    };
    for (const c of conversations) counts[c.status]++;
    return counts;
  }, [conversations]);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-[var(--color-border)] bg-white p-5">
        <div className="mb-1 flex items-center gap-2">
          <MessageCircle size={18} className="text-[var(--color-accent)]" />
          <h2 className="text-base font-bold text-[var(--color-ink)]">Conversations</h2>
        </div>
        <p className="text-sm text-[var(--color-text-muted)]">
          Suivi en temps réel des conversations WhatsApp et du widget IA du site. L&apos;IA continue
          de répondre automatiquement même si vous n&apos;êtes pas sur cette page.
        </p>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
        {/* Liste des conversations */}
        <div className="flex flex-col rounded-xl border border-[var(--color-border)] bg-white">
          <div className="border-b border-[var(--color-border)] p-3">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom ou téléphone..."
                className="w-full rounded-lg border border-[var(--color-border)] py-1.5 pl-8 pr-8 text-xs"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                  aria-label="Effacer la recherche"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 border-b border-[var(--color-border)] p-3">
            {(["all", "HUMAN_REQUIRED", "AI_ACTIVE", "HUMAN_ACTIVE", "CLOSED"] as const).map((key) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                  statusFilter === key
                    ? "bg-[var(--color-ink)] text-white"
                    : "bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-slate-200"
                }`}
              >
                {key === "all" ? "Toutes" : STATUS_LABELS[key]}
                {key !== "all" && filterCounts[key] > 0 && ` (${filterCounts[key]})`}
              </button>
            ))}
          </div>

          <div className="flex max-h-[640px] flex-col overflow-y-auto">
            {loading && <p className="p-4 text-sm text-[var(--color-text-muted)]">Chargement…</p>}
            {!loading && filtered.length === 0 && (
              <p className="p-4 text-sm text-[var(--color-text-muted)]">Aucune conversation pour le moment.</p>
            )}
            {filtered.map((c) => {
              const lastMessage = c.messages[c.messages.length - 1];
              return (
                <button
                  key={c.id}
                  id={`conversation-row-${c.id}`}
                  onClick={() => setSelectedId(c.id)}
                  className={`flex flex-col gap-1 border-b border-[var(--color-border)] p-3.5 text-left transition-colors last:border-b-0 ${
                    selectedId === c.id ? "bg-[var(--color-surface-2)]" : "hover:bg-[var(--color-surface-2)]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--color-ink)]">
                      {c.customerName ||
                        c.customerPhone ||
                        (c.channel === "web" ? "Visiteur site" : c.channel === "test" ? "Test" : "Client")}
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--color-text-muted)]">{timeAgo(c.updatedAt)}</span>
                  </div>
                  {lastMessage && (
                    <p className="truncate text-xs text-[var(--color-text-muted)]">
                      {lastMessage.role === "assistant" ? "IA : " : ""}
                      {lastMessage.content}
                    </p>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${SCORE_STYLES[c.score]}`}>
                      {c.score}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[c.status]}`}>
                      {STATUS_LABELS[c.status]}
                    </span>
                    <span className="rounded-full bg-[var(--color-surface-2)] px-2 py-0.5 text-[10px] text-[var(--color-text-muted)]">
                      {CHANNEL_LABELS[c.channel]}
                    </span>
                    {c.category && (
                      <span className="rounded-full bg-[var(--color-surface-2)] px-2 py-0.5 text-[10px] text-[var(--color-text-muted)]">
                        {c.category}
                      </span>
                    )}
                    {c.conversionStatus && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${CONVERSION_STATUS_STYLES[c.conversionStatus]}`}
                      >
                        {CONVERSION_STATUS_LABELS[c.conversionStatus]}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Détail de la conversation */}
        {selected && (
          <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_300px]">
            <div className="flex flex-col rounded-xl border border-[var(--color-border)] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] px-4 py-3">
                <div>
                  <p className="text-sm font-bold text-[var(--color-ink)]">
                    {selected.customerName || selected.customerPhone || "Conversation test"}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {selected.customerPhone} · {formatDateTime(selected.createdAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => void transformToOperations()}
                    disabled={extracting}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-accent)] bg-[var(--color-accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--color-accent)] hover:bg-[var(--color-accent)]/20 disabled:opacity-50"
                  >
                    {extracting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    Transformer en opérations commerciales
                  </button>
                  {selected.status !== "HUMAN_ACTIVE" && selected.status !== "CLOSED" && (
                    <button
                      onClick={() => changeStatus("HUMAN_ACTIVE")}
                      disabled={actionPending}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)] disabled:opacity-50"
                    >
                      <Pause size={13} /> Prendre la main
                    </button>
                  )}
                  {selected.status === "HUMAN_ACTIVE" && (
                    <button
                      onClick={() => changeStatus("AI_ACTIVE")}
                      disabled={actionPending}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)] disabled:opacity-50"
                    >
                      <Play size={13} /> Réactiver l&apos;IA
                    </button>
                  )}
                  {selected.status === "CLOSED" && (
                    <button
                      onClick={() => changeStatus("AI_ACTIVE")}
                      disabled={actionPending}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)] disabled:opacity-50"
                    >
                      <Play size={13} /> Rouvrir
                    </button>
                  )}
                  {selected.status !== "CLOSED" && (
                    <button
                      onClick={() => changeStatus("CLOSED")}
                      disabled={actionPending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-black/80 disabled:opacity-50"
                    >
                      <CheckCircle2 size={13} /> Marquer traité
                    </button>
                  )}
                </div>
              </div>

              <div className="flex h-[440px] flex-col gap-3 overflow-y-auto p-4">
                {selected.messages.map((m: ConversationMessage) => (
                  <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`flex max-w-[80%] items-start gap-2 ${m.role === "user" ? "flex-row-reverse" : ""}`}
                    >
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          m.role === "user" ? "bg-[var(--color-ink)] text-white" : "bg-[var(--color-accent)] text-white"
                        }`}
                      >
                        {m.role === "user" ? <User size={14} /> : <Bot size={14} />}
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-sm ${
                            m.role === "user"
                              ? "bg-[var(--color-ink)] text-white"
                              : "bg-[var(--color-surface-2)] text-[var(--color-text)]"
                          }`}
                        >
                          {m.content}
                        </div>
                        <span
                          className={`text-[10px] text-[var(--color-text-muted)] ${
                            m.role === "user" ? "text-end" : ""
                          }`}
                        >
                          {formatDateTime(m.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>

              {selected.status === "HUMAN_ACTIVE" && (
                <form onSubmit={sendReply} className="flex items-center gap-2 border-t border-[var(--color-border)] p-3">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Répondre au client sur WhatsApp…"
                    className="admin-input flex-1"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#0b58ad] disabled:opacity-50"
                  >
                    <PhoneOutgoing size={14} />
                  </button>
                </form>
              )}
            </div>

            {/* Panneau infos */}
            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Score du lead
                </p>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${SCORE_STYLES[selected.score]}`}
                >
                  <Flame size={14} /> {selected.score}
                </span>
                {selected.scoreReasons.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs text-[var(--color-text-muted)]">
                    {selected.scoreReasons.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Détection
                </p>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">Langue</dt>
                    <dd className="font-medium text-[var(--color-ink)]">{selected.language ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">Catégorie</dt>
                    <dd className="text-end font-medium text-[var(--color-ink)]">{selected.category ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">Statut</dt>
                    <dd className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[selected.status]}`}>
                      {STATUS_LABELS[selected.status]}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Données extraites
                </p>
                {qualificationEntries.length > 0 ? (
                  <dl className="space-y-1.5 text-sm">
                    {qualificationEntries.map(([key, value]) => (
                      <div key={key} className="flex justify-between gap-2">
                        <dt className="text-[var(--color-text-muted)]">{QUALIFICATION_LABELS[key]}</dt>
                        <dd className="text-end font-medium text-[var(--color-ink)]">{String(value)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-[var(--color-text-muted)]">—</p>
                )}
              </div>

              <div className="rounded-xl border border-[var(--color-border)] bg-white p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">Résumé</p>
                <p className="text-sm text-[var(--color-text)]">{selected.summary ?? "—"}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 p-4">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[var(--color-accent)]" />
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Opérations commerciales détectées</h3>
            </div>
            {extractError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{extractError}</div>
            )}
            {loadingOperations && <p className="text-sm text-[var(--color-text-muted)]">Chargement…</p>}
            {!loadingOperations && operations.length === 0 && !extractError && (
              <p className="text-sm text-[var(--color-text-muted)]">
                Aucune opération détectée pour l&apos;instant — cliquez sur « Transformer en opérations commerciales »
                pour analyser toute la conversation.
              </p>
            )}
            <div className="flex flex-col gap-3">
              {operations.map((op) => (
                <CommercialOperationCard key={op.id} operation={op} onUpdated={handleOperationUpdated} />
              ))}
            </div>
          </div>
          </div>
        )}
        {!selected && (
          <div className="flex items-center justify-center rounded-xl border border-dashed border-[var(--color-border)] bg-white p-12 text-sm text-[var(--color-text-muted)]">
            Sélectionnez une conversation pour voir le détail.
          </div>
        )}
      </div>
    </div>
  );
}
