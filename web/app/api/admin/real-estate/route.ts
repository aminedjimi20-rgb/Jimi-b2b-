import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import {
  getRealEstateListings,
  addRealEstateListing,
  type RealEstateKind,
  type RealEstateActivity,
  type RealEstateStatus,
} from "@/lib/realEstateStore";
import { sanitizeUrl } from "@/lib/sanitize";

const VALID_KINDS: RealEstateKind[] = ["terrain", "usine", "hangar", "local", "atelier", "autre"];
const VALID_ACTIVITIES: RealEstateActivity[] = ["vente", "location"];
const VALID_STATUSES: RealEstateStatus[] = ["draft", "pending", "published", "rejected", "reserved", "sold", "rented"];

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const listings = await getRealEstateListings();
  return NextResponse.json({ listings });
}

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body?.title || !body.wilaya || !VALID_KINDS.includes(body.kind as RealEstateKind)) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }
  const activity = VALID_ACTIVITIES.includes(body.activity as RealEstateActivity)
    ? (body.activity as RealEstateActivity)
    : "vente";
  const status = VALID_STATUSES.includes(body.status as RealEstateStatus) ? (body.status as RealEstateStatus) : "draft";

  const listing = await addRealEstateListing({
    kind: body.kind as RealEstateKind,
    activity,
    title: String(body.title).slice(0, 200),
    wilaya: String(body.wilaya).slice(0, 100),
    commune: body.commune ? String(body.commune).slice(0, 100) : undefined,
    surface: body.surface ? String(body.surface).slice(0, 50) : undefined,
    description: body.description ? String(body.description).slice(0, 2000) : "",
    price: body.price ? Number(body.price) : null,
    priceOnRequest: Boolean(body.priceOnRequest),
    // Un bien marqué vendu/loué ne doit plus apparaître disponible sur le
    // site public, même si l'admin a coché "disponible" par erreur.
    available: status === "sold" || status === "rented" ? false : body.available !== false,
    status,
    photos: Array.isArray(body.photos)
      ? body.photos.map((p) => sanitizeUrl(p)).filter((p): p is string => Boolean(p)).slice(0, 10)
      : [],
    videoUrl: body.videoUrl ? sanitizeUrl(body.videoUrl) : null,
    ownerId: typeof body.ownerId === "string" ? body.ownerId : null,
  });

  return NextResponse.json({ ok: true, listing });
}
