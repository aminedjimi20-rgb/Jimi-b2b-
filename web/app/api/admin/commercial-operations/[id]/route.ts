import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getOperationById, updateOperation, type OperationFields } from "@/lib/commercialOperations";
import { createFromOperation } from "@/lib/commercialOperationsRouting";

type Action = "save" | "confirm" | "ignore";
const VALID_ACTIONS: Action[] = ["save", "confirm", "ignore"];

/** Les 3 actions de la carte de validation (section 4) :
 *  - "save"    : "Enregistrer en brouillon" — garde les modifications,
 *                l'opération reste "proposed", rien n'est créé.
 *  - "confirm" : "Confirmer et créer" — valide les champs requis pour ce
 *                type d'opération puis crée réellement l'enregistrement
 *                (Machine/Part/WantedListing/Lead) ; en cas d'information
 *                manquante, ne crée rien et renvoie l'erreur précise. Si un
 *                doublon potentiel a été détecté (possibleDuplicate), une
 *                confirmation explicite (`confirmDuplicate: true`) est
 *                exigée avant toute création réelle — jamais un blocage
 *                permanent, juste une étape de validation supplémentaire
 *                que l'admin peut toujours franchir.
 *  - "ignore"  : "Ignorer cette opération" — ne crée jamais rien, marque
 *                simplement la proposition comme traitée. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = (await request.json().catch(() => null)) as {
    action?: Action;
    fields?: Partial<OperationFields>;
    selectedPhotos?: string[];
    confirmDuplicate?: boolean;
  } | null;

  if (!body?.action || !VALID_ACTIONS.includes(body.action)) {
    return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  }

  const existing = await getOperationById(id);
  if (!existing) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (existing.status !== "proposed") {
    // Déjà décidée (créée ou ignorée) — jamais re-déclenchée deux fois.
    return NextResponse.json({ error: "already_decided", operation: existing }, { status: 409 });
  }

  const fieldsPatch = body.fields;
  const selectedPhotos = Array.isArray(body.selectedPhotos)
    ? body.selectedPhotos.filter((p): p is string => typeof p === "string")
    : undefined;

  if (body.action === "ignore") {
    const updated = await updateOperation(id, { status: "ignored" });
    return NextResponse.json({ operation: updated });
  }

  if (body.action === "save") {
    const updated = await updateOperation(id, {
      ...(fieldsPatch ? { fields: fieldsPatch as OperationFields } : {}),
      ...(selectedPhotos ? { selectedPhotos } : {}),
    });
    return NextResponse.json({ operation: updated });
  }

  // "confirm" : on sauvegarde d'abord les éventuelles modifications, puis
  // on tente la création réelle à partir de l'état à jour.
  const withEdits = await updateOperation(id, {
    ...(fieldsPatch ? { fields: fieldsPatch as OperationFields } : {}),
    ...(selectedPhotos ? { selectedPhotos } : {}),
  });
  if (!withEdits) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // Doublon potentiel détecté à l'extraction : la validation humaine reste
  // décisive (on ne bloque jamais), mais une confirmation explicite et
  // distincte du simple clic "Confirmer et créer" est exigée — l'admin voit
  // clairement l'annonce existante avant de dupliquer volontairement.
  if (withEdits.possibleDuplicate && !body.confirmDuplicate) {
    return NextResponse.json(
      { error: "duplicate_confirmation_required", duplicate: withEdits.possibleDuplicate, operation: withEdits },
      { status: 409 }
    );
  }

  const result = await createFromOperation(withEdits);
  if (!result.ok) {
    return NextResponse.json({ error: "validation_failed", errors: result.errors, operation: withEdits }, { status: 422 });
  }

  const updated = await updateOperation(id, { status: "created", resultRef: result.resultRef });
  return NextResponse.json({ operation: updated });
}
