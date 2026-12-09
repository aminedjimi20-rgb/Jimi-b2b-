import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getConversationById } from "@/lib/conversationsStore";
import { extractOperations, assignPhotosToOperations } from "@/lib/ai/operationExtraction";
import { replaceProposedOperations, emptyOperationFields, type NewOperationInput } from "@/lib/commercialOperations";
import { findPossibleDuplicate } from "@/lib/commercialOperationsRouting";

export const maxDuration = 60;

/**
 * "Transformer en opérations commerciales" (bouton Dashboard admin) : lance
 * une analyse IA unique sur toute la conversation et remplace les
 * propositions encore "proposed" par le résultat — les opérations déjà
 * "created"/"ignored" ne sont jamais retouchées (conversion partielle ->
 * reprise exacte au prochain clic). Ne crée jamais rien de réel : seules
 * des propositions, à valider une par une (voir PATCH
 * /api/admin/commercial-operations/[id]).
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const conversation = await getConversationById(id);
  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (!conversation.customerPhone) {
    // Un numéro WhatsApp est indispensable : c'est la clé de contact de
    // toute opération créée (vendeur/acheteur/lead) — voir requirement 5.
    return NextResponse.json({ error: "no_phone" }, { status: 409 });
  }

  let extracted;
  try {
    extracted = await extractOperations({
      messages: conversation.messages,
      summary: conversation.summary,
      qualification: conversation.qualification,
    });
  } catch (error) {
    // Jamais masquer l'erreur réelle : la trace complète va dans les logs
    // serveur (jamais affichée au client), mais un résumé sans secret (le
    // SDK Anthropic ne renvoie jamais la clé d'API dans ses messages
    // d'erreur) part vers l'admin pour qu'il comprenne la cause sans avoir
    // à consulter les logs Vercel.
    console.error("Échec de l'analyse de conversation en opérations commerciales :", error);
    const detail = error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
    return NextResponse.json({ error: "extraction_failed", detail }, { status: 503 });
  }

  // Associe chaque photo reçue à l'opération la plus pertinente plutôt que
  // de proposer le même pool complet à toutes les opérations détectées
  // (voir lib/ai/operationExtraction.ts pour l'heuristique).
  const photosPerOperation = assignPhotosToOperations(conversation.messages, extracted);

  const inputs: NewOperationInput[] = [];
  for (const [index, item] of extracted.entries()) {
    const fields = { ...emptyOperationFields(), ...item.fields };
    const possibleDuplicate = await findPossibleDuplicate(item.kind, conversation.customerPhone, fields);
    inputs.push({
      conversationId: conversation.id,
      contactPhone: conversation.customerPhone,
      contactName: conversation.customerName,
      kind: item.kind,
      fields,
      missingFields: item.missingFields,
      photos: photosPerOperation[index],
      possibleDuplicate,
    });
  }

  const operations = await replaceProposedOperations(conversation.id, inputs);
  return NextResponse.json({ operations });
}
