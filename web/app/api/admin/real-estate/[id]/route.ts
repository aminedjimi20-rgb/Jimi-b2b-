import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import {
  updateRealEstateListing,
  deleteRealEstateListing,
  type RealEstateKind,
  type RealEstateActivity,
  type RealEstateStatus,
  type RealEstateInput,
} from "@/lib/realEstateStore";
import { sanitizeUrl } from "@/lib/sanitize";

const VALID_KINDS: RealEstateKind[] = ["terrain", "usine", "hangar", "local", "atelier", "autre"];
const VALID_ACTIVITIES: RealEstateActivity[] = ["vente", "location"];
const VALID_STATUSES: RealEstateStatus[] = ["draft", "pending", "published", "rejected", "reserved", "sold", "rented"];

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const patch: Partial<RealEstateInput> = {};
  if ("kind" in body) {
    if (!VALID_KINDS.includes(body.kind as RealEstateKind)) {
      return NextResponse.json({ error: "invalid_kind" }, { status: 400 });
    }
    patch.kind = body.kind as RealEstateKind;
  }
  if ("activity" in body) {
    if (!VALID_ACTIVITIES.includes(body.activity as RealEstateActivity)) {
      return NextResponse.json({ error: "invalid_activity" }, { status: 400 });
    }
    patch.activity = body.activity as RealEstateActivity;
  }
  if ("status" in body) {
    if (!VALID_STATUSES.includes(body.status as RealEstateStatus)) {
      return NextResponse.json({ error: "invalid_status" }, { status: 400 });
    }
    patch.status = body.status as RealEstateStatus;
    // Un bien vendu/loué ne doit plus apparaître disponible sur le site
    // public — jamais besoin d'un second clic pour le masquer.
    if (patch.status === "sold" || patch.status === "rented") patch.available = false;
  }
  if (typeof body.title === "string") patch.title = body.title.slice(0, 200);
  if (typeof body.wilaya === "string") patch.wilaya = body.wilaya.slice(0, 100);
  if (typeof body.commune === "string") patch.commune = body.commune.slice(0, 100) || undefined;
  if (typeof body.surface === "string") patch.surface = body.surface.slice(0, 50) || undefined;
  if (typeof body.description === "string") patch.description = body.description.slice(0, 2000);
  if ("price" in body) patch.price = body.price ? Number(body.price) : null;
  if ("priceOnRequest" in body) patch.priceOnRequest = Boolean(body.priceOnRequest);
  if ("available" in body && patch.available === undefined) patch.available = Boolean(body.available);
  if ("photos" in body) {
    patch.photos = Array.isArray(body.photos)
      ? body.photos.map((p) => sanitizeUrl(p)).filter((p): p is string => Boolean(p)).slice(0, 10)
      : [];
  }
  if ("videoUrl" in body) patch.videoUrl = body.videoUrl ? sanitizeUrl(body.videoUrl) : null;
  if (typeof body.ownerId === "string") patch.ownerId = body.ownerId;

  const listing = await updateRealEstateListing(id, patch);
  if (!listing) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, listing });
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  await deleteRealEstateListing(id);
  return NextResponse.json({ ok: true });
}
