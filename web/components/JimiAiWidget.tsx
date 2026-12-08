"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Bot, Send, X } from "lucide-react";
import { buildWhatsAppLink } from "@/config/site.config";
import type { Conversation, ConversationMessage } from "@/lib/types";

const STORAGE_KEY = "jimi-ai-web-conversation-id";

// Aucune image de mascotte n'a été trouvée dans le code ni dans le dossier
// public (voir rapport) : icône de substitution en attendant l'asset réel.
// Pour brancher la vraie mascotte, remplacer MASCOT_IMAGE_URL par son URL
// Cloudinary — le <Bot> ci-dessous reste alors un simple fallback si
// l'image ne charge pas.
const MASCOT_IMAGE_URL: string | null = null;

const LINK_PATTERN = /\[([^\]]+)\]\((\/[^\s)]+)\)/g;

/** Rend le texte d'un message en transformant les liens "[texte](/chemin)"
 *  (seule mise en forme que le prompt système autorise l'IA à utiliser) en
 *  vrais liens internes, localisés automatiquement via i18n/navigation. */
function renderMessageContent(content: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  LINK_PATTERN.lastIndex = 0;
  while ((match = LINK_PATTERN.exec(content))) {
    if (match.index > lastIndex) nodes.push(content.slice(lastIndex, match.index));
    nodes.push(
      <Link key={key++} href={match[2]} className="font-semibold underline underline-offset-2">
        {match[1]}
      </Link>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) nodes.push(content.slice(lastIndex));
  return nodes;
}

export function JimiAiWidget() {
  const t = useTranslations("aiWidget");
  const [open, setOpen] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [conversation?.messages.length, open]);

  useEffect(() => {
    if (!open || hasLoadedOnceRef.current) return;
    hasLoadedOnceRef.current = true;
    const storedId = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (!storedId) return;
    (async () => {
      try {
        const res = await fetch(`/api/ai/web-chat?conversationId=${encodeURIComponent(storedId)}`);
        if (res.ok) {
          const json = (await res.json()) as { conversation: Conversation };
          setConversation(json.conversation);
        } else {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        // Pas de connexion / pas grave : le widget repart simplement sur
        // une nouvelle conversation au premier message envoyé.
      }
    })();
  }, [open]);

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    const message = input.trim();
    if (!message || sending) return;
    setError(null);
    setInput("");
    setSending(true);

    // Affichage optimiste du message client avant la réponse du serveur.
    const optimisticTurn: ConversationMessage = {
      id: `optimistic-${Date.now()}`,
      role: "user",
      content: message,
      createdAt: new Date().toISOString(),
    };
    setConversation((prev) =>
      prev
        ? { ...prev, messages: [...prev.messages, optimisticTurn] }
        : ({
            id: "",
            channel: "web",
            customerPhone: null,
            customerName: null,
            status: "AI_ACTIVE",
            language: null,
            category: null,
            score: "COLD",
            scoreReasons: [],
            qualification: {},
            summary: null,
            messages: [optimisticTurn],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          } as Conversation)
    );

    try {
      const storedId = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      const res = await fetch("/api/ai/web-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: storedId || undefined, message }),
      });
      const json = (await res.json()) as { conversationId?: string; conversation?: Conversation; error?: string };
      if (json.conversationId && typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, json.conversationId);
      }
      if (res.ok && json.conversation) {
        setConversation(json.conversation);
      } else {
        // Le message client est déjà persisté côté serveur (voir
        // lib/ai/agent.ts) même si la réponse IA a échoué : on garde la
        // conversation affichée telle quelle et on signale juste l'erreur.
        setError(t("errorMessage"));
      }
    } catch {
      setError(t("errorMessage"));
    } finally {
      setSending(false);
    }
  }

  const messages = conversation?.messages.filter((m) => m.role === "user" || m.role === "assistant") ?? [];
  const status = conversation?.status ?? "AI_ACTIVE";
  const inputDisabled = sending || status === "CLOSED";
  const whatsappFallbackLink = buildWhatsAppLink(t("errorMessage"));

  return (
    <div className="fixed bottom-5 start-5 z-40 flex flex-col items-start gap-3">
      {open && (
        <div className="animate-fade-up flex h-[28rem] w-[22rem] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-xl">
          <div className="flex items-center gap-3 bg-[var(--color-accent)] px-4 py-3 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
              {MASCOT_IMAGE_URL ? (
                // eslint-disable-next-line @next/next/no-img-element -- mascotte hébergée sur Cloudinary, URL inconnue au build
                <img src={MASCOT_IMAGE_URL} alt="" className="h-9 w-9 rounded-full object-cover" />
              ) : (
                <Bot size={20} />
              )}
            </span>
            <div className="flex-1">
              <p className="text-sm font-bold leading-tight">{t("title")}</p>
              <p className="text-xs text-white/80">{t("subtitle")}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("closeLabel")}
              className="rounded-md p-1 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-[var(--color-surface-2)] p-3">
            <div className="max-w-[85%] rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-sm text-[var(--color-text)] shadow-sm">
              {t("welcome")}
            </div>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm ${
                  m.role === "user"
                    ? "ms-auto rounded-se-sm bg-[var(--color-accent)] text-white"
                    : "rounded-ss-sm bg-white text-[var(--color-text)]"
                }`}
              >
                {renderMessageContent(m.content)}
              </div>
            ))}
            {sending && (
              <div className="max-w-[85%] rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-sm text-[var(--color-text-muted)] shadow-sm">
                {t("thinking")}
              </div>
            )}
            {status === "HUMAN_REQUIRED" || status === "HUMAN_ACTIVE" ? (
              <div className="rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-muted)]">
                {t("humanRequired")}
              </div>
            ) : null}
            {status === "CLOSED" && (
              <div className="rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-muted)]">
                {t("closed")}
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}{" "}
                <a href={whatsappFallbackLink} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                  {t("whatsappFallback")}
                </a>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={sendMessage} className="flex items-center gap-2 border-t border-[var(--color-border)] p-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("placeholder")}
              disabled={inputDisabled}
              maxLength={2000}
              className="flex-1 rounded-full border border-[var(--color-border)] px-3.5 py-2 text-sm outline-none focus:border-[var(--color-accent)] disabled:bg-[var(--color-surface-2)]"
            />
            <button
              type="submit"
              disabled={inputDisabled || !input.trim()}
              aria-label={t("send")}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-white transition-opacity disabled:opacity-40"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t("closeLabel") : t("openLabel")}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-accent)] text-white shadow-lg shadow-black/20 transition-transform hover:scale-105 active:scale-95 md:h-16 md:w-16"
      >
        {open ? (
          <X size={26} />
        ) : MASCOT_IMAGE_URL ? (
          // eslint-disable-next-line @next/next/no-img-element -- mascotte hébergée sur Cloudinary, URL inconnue au build
          <img src={MASCOT_IMAGE_URL} alt="" className="h-full w-full rounded-full object-cover" />
        ) : (
          <Bot size={28} strokeWidth={2} />
        )}
        {!open && <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-[var(--color-accent)]/40" />}
      </button>
    </div>
  );
}
