import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getConversations } from "@/lib/conversationsStore";
import { getAllOperations, computeConversionStatus } from "@/lib/commercialOperations";
import type { Conversation } from "@/lib/types";

function hasLiveExtraction(conversation: Conversation): boolean {
  if (conversation.summary) return true;
  return Object.values(conversation.qualification).some(
    (v) => v !== null && v !== undefined && v !== "" && v !== false && v !== "non precise"
  );
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const [conversations, allOperations] = await Promise.all([getConversations(), getAllOperations()]);

  // Un seul passage sur l'ensemble des opérations (petite collection),
  // plutôt qu'une requête par conversation — voir lib/commercialOperations.ts.
  const operationsByConversation = new Map<string, typeof allOperations>();
  for (const op of allOperations) {
    const list = operationsByConversation.get(op.conversationId) ?? [];
    list.push(op);
    operationsByConversation.set(op.conversationId, list);
  }

  const withStatus = conversations.map((c) => ({
    ...c,
    conversionStatus: computeConversionStatus(operationsByConversation.get(c.id) ?? [], hasLiveExtraction(c)),
  }));

  return NextResponse.json({ conversations: withStatus });
}
