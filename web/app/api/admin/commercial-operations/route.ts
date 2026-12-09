import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getOperationsByConversation } from "@/lib/commercialOperations";

/** Liste les opérations commerciales (proposées/créées/ignorées) d'une
 *  conversation — permet au Dashboard d'afficher les propositions encore
 *  en attente sans devoir relancer une analyse à chaque ouverture. */
export async function GET(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const conversationId = request.nextUrl.searchParams.get("conversationId");
  if (!conversationId) {
    return NextResponse.json({ error: "missing_conversation_id" }, { status: 400 });
  }
  const operations = await getOperationsByConversation(conversationId);
  return NextResponse.json({ operations });
}
