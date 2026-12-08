"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { Paperclip, Send, X } from "lucide-react";
import { buildWhatsAppLink } from "@/config/site.config";
import { optimizeCloudinaryUrl } from "@/lib/cloudinary";
import { isSupportedChatImage, uploadChatImage, CHAT_IMAGE_ACCEPT } from "@/lib/cloudinaryUpload";
import type { PublicConversationView } from "@/app/api/ai/web-chat/route";
import type { ConversationMessage } from "@/lib/types";
import mascotImage from "@/public/mascot/jimi-robot.png";

const STORAGE_KEY = "jimi-ai-web-conversation-id";
const THUMB_WIDTH = 280;

const LINK_PATTERN = /\[([^\]]+)\]\((\/[^\s)]+)\)/g;
// Une ligne entière composée d'une URL de livraison Cloudinary — format
// déterministe produit par buildProductBlock() (lib/ai/agent.ts) pour la
// photo réelle d'une machine/pièce identifiée, jamais écrit par l'IA elle-même.
const IMAGE_LINE_PATTERN = /^https:\/\/res\.cloudinary\.com\/\S+\.(jpg|jpeg|png|webp)(\?\S*)?$/i;

function renderLine(line: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  LINK_PATTERN.lastIndex = 0;
  while ((match = LINK_PATTERN.exec(line))) {
    if (match.index > lastIndex) nodes.push(line.slice(lastIndex, match.index));
    nodes.push(
      <Link key={`${keyPrefix}-${key++}`} href={match[2]} className="font-semibold underline underline-offset-2">
        {match[1]}
      </Link>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) nodes.push(line.slice(lastIndex));
  return nodes;
}

/** Rend le texte d'un message en transformant : les liens "[texte](/chemin)"
 *  (seule mise en forme que le prompt système autorise l'IA à écrire
 *  elle-même) en vrais liens internes localisés, et toute ligne entière
 *  constituée d'une URL photo Cloudinary (ajoutée par le code, jamais par
 *  l'IA — voir buildProductBlock) en vignette affichée directement. */
function renderMessageContent(content: string): ReactNode[] {
  const lines = content.split("\n");
  const nodes: ReactNode[] = [];
  lines.forEach((line, i) => {
    if (i > 0) nodes.push(<br key={`br-${i}`} />);
    const trimmed = line.trim();
    if (IMAGE_LINE_PATTERN.test(trimmed)) {
      nodes.push(
        // eslint-disable-next-line @next/next/no-img-element -- URL Cloudinary dynamique, générée à l'exécution
        <img
          key={`img-${i}`}
          src={optimizeCloudinaryUrl(trimmed, THUMB_WIDTH)}
          alt=""
          className="my-1 max-h-40 rounded-lg object-cover"
        />
      );
    } else {
      nodes.push(...renderLine(line, `l${i}`));
    }
  });
  return nodes;
}

function MascotAvatar({ size }: { size: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-black/5"
      style={{ width: size, height: size }}
    >
      <Image src={mascotImage} alt="" width={size} height={size} className="h-full w-full object-contain p-0.5" />
    </span>
  );
}

function emptyConversation(): PublicConversationView {
  return { id: "", status: "AI_ACTIVE", messages: [] };
}

export function JimiAiWidget() {
  const t = useTranslations("aiWidget");
  const [open, setOpen] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [conversation, setConversation] = useState<PublicConversationView | null>(null);
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
          const json = (await res.json()) as { conversation: PublicConversationView };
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

  // Libère l'URL locale de prévisualisation quand elle n'est plus utilisée.
  useEffect(() => {
    return () => {
      if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
    };
  }, [pendingImage]);

  function pickImage() {
    fileInputRef.current?.click();
  }

  function onImageSelected(file: File | null) {
    if (!file) return;
    setError(null);
    if (!isSupportedChatImage(file)) {
      setError(t("errorImageUnsupported"));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
    setPendingImage({ file, previewUrl: URL.createObjectURL(file) });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removePendingImage() {
    if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
    setPendingImage(null);
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    const message = input.trim();
    const imageToSend = pendingImage;
    if (!message && !imageToSend) return;
    if (sending) return;

    setError(null);
    setInput("");
    setPendingImage(null);
    setSending(true);

    let uploadedImageUrl: string | null = null;
    if (imageToSend) {
      try {
        uploadedImageUrl = await uploadChatImage(imageToSend.file);
      } catch {
        setError(t("errorImageUpload"));
        setSending(false);
        setInput(message);
        setPendingImage(imageToSend);
        return;
      } finally {
        URL.revokeObjectURL(imageToSend.previewUrl);
      }
    }

    // Affichage optimiste du message client avant la réponse du serveur.
    const optimisticTurn: ConversationMessage = {
      id: `optimistic-${Date.now()}`,
      role: "user",
      content: message,
      createdAt: new Date().toISOString(),
      ...(uploadedImageUrl ? { mediaUrls: [uploadedImageUrl] } : {}),
    };
    setConversation((prev) => {
      const base = prev ?? emptyConversation();
      return { ...base, messages: [...base.messages, optimisticTurn] };
    });

    try {
      const storedId = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      const res = await fetch("/api/ai/web-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: storedId || undefined,
          message,
          imageUrls: uploadedImageUrl ? [uploadedImageUrl] : undefined,
        }),
      });
      const json = (await res.json()) as {
        conversationId?: string;
        conversation?: PublicConversationView;
        error?: string;
      };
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

  const messages = conversation?.messages ?? [];
  const status = conversation?.status ?? "AI_ACTIVE";
  const inputDisabled = sending || status === "CLOSED";
  const canSend = (input.trim().length > 0 || Boolean(pendingImage)) && !inputDisabled;
  const whatsappFallbackLink = buildWhatsAppLink(t("errorMessage"));

  return (
    <div className="fixed bottom-5 start-5 z-40 flex flex-col items-start gap-3">
      {open && (
        <div className="animate-fade-up flex h-[28rem] w-[22rem] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-xl">
          <div className="flex items-center gap-3 bg-[var(--color-accent)] px-4 py-3 text-white">
            <MascotAvatar size={36} />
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
            <div className="flex items-end gap-2">
              <MascotAvatar size={24} />
              <div className="max-w-[78%] rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-sm text-[var(--color-text)] shadow-sm">
                {t("welcome")}
              </div>
            </div>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex items-end gap-2 ${m.role === "user" ? "justify-end" : ""}`}
              >
                {m.role === "assistant" && <MascotAvatar size={24} />}
                <div
                  className={`max-w-[78%] overflow-hidden rounded-2xl px-3 py-2 text-sm shadow-sm ${
                    m.role === "user"
                      ? "rounded-se-sm bg-[var(--color-accent)] text-white"
                      : "rounded-ss-sm bg-white text-[var(--color-text)]"
                  }`}
                >
                  {m.mediaUrls?.[0] && (
                    // eslint-disable-next-line @next/next/no-img-element -- URL Cloudinary dynamique, générée à l'exécution
                    <img
                      src={optimizeCloudinaryUrl(m.mediaUrls[0], THUMB_WIDTH)}
                      alt=""
                      className="mb-1.5 max-h-48 w-full rounded-lg object-cover"
                    />
                  )}
                  {m.content && renderMessageContent(m.content)}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex items-end gap-2">
                <MascotAvatar size={24} />
                <div className="max-w-[78%] rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-sm text-[var(--color-text-muted)] shadow-sm">
                  {t("thinking")}
                </div>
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

          <form onSubmit={sendMessage} className="border-t border-[var(--color-border)] p-2.5">
            {pendingImage && (
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- prévisualisation locale (URL.createObjectURL), jamais une vraie URL distante */}
                <img src={pendingImage.previewUrl} alt="" className="h-10 w-10 rounded-md object-cover" />
                <span className="flex-1 truncate text-xs text-[var(--color-text-muted)]">{pendingImage.file.name}</span>
                <button
                  type="button"
                  onClick={removePendingImage}
                  aria-label={t("removeImage")}
                  className="rounded-md p-1 text-[var(--color-text-muted)] hover:bg-white"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={CHAT_IMAGE_ACCEPT}
                className="hidden"
                onChange={(e) => onImageSelected(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                onClick={pickImage}
                disabled={inputDisabled || Boolean(pendingImage)}
                aria-label={t("attachLabel")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-text-muted)] hover:bg-[var(--color-surface-2)] disabled:opacity-40"
              >
                <Paperclip size={18} />
              </button>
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
                disabled={!canSend}
                aria-label={t("send")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-white transition-opacity disabled:opacity-40"
              >
                <Send size={16} />
              </button>
            </div>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t("closeLabel") : t("openLabel")}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-lg shadow-black/20 ring-1 ring-black/5 transition-transform hover:scale-105 active:scale-95 md:h-16 md:w-16"
      >
        {open ? (
          <X size={26} className="text-[var(--color-ink)]" />
        ) : (
          <Image
            src={mascotImage}
            alt={t("openLabel")}
            fill
            sizes="(min-width: 768px) 64px, 56px"
            className="rounded-full object-contain p-1.5"
            priority
          />
        )}
        {!open && <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-[var(--color-accent)]/40" />}
      </button>
    </div>
  );
}
