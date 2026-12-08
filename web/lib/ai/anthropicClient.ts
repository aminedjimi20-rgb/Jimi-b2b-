import Anthropic from "@anthropic-ai/sdk";

/** Client Anthropic partagé — utilisé par lib/ai/anthropicProvider.ts
 *  (conversation commerciale WhatsApp/widget) et
 *  lib/ai/operationExtraction.ts (extraction multi-opérations pour le
 *  Dashboard admin). Centralise la vérification de la clé et la mise en
 *  cache de l'instance, pour ne jamais la dupliquer. */

let cached: Anthropic | null = null;

export function getAnthropicClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      "ANTHROPIC_API_KEY manquante — ajoutez-la dans .env.local (ou les variables d'environnement Vercel) pour activer l'assistant IA."
    );
  }
  if (!cached) cached = new Anthropic();
  return cached;
}
