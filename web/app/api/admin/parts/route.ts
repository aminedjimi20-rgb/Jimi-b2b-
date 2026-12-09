import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getParts } from "@/lib/data";
import { addRuntimePart, type AdminPartInput } from "@/lib/partsStore";
import { sanitizeUrl } from "@/lib/sanitize";
import { notifyNewProduct } from "@/lib/pushNotifications";
import type { PartCategory, PartCondition, PartStatus, ListingActivity } from "@/lib/types";

const VALID_CATEGORIES: PartCategory[] = [
  "electrique",
  "electronique",
  "hydraulique",
  "mecanique",
  "automatisme",
  "plc-hmi",
  "variateurs",
  "servo-moteurs",
  "moules",
  "autre",
];
const VALID_CONDITIONS: PartCondition[] = ["neuf", "occasion", "renove"];
const VALID_STATUSES: PartStatus[] = ["draft", "published", "reserved", "sold", "archived"];
const VALID_ACTIVITIES: ListingActivity[] = ["vente", "location"];

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parts = await getParts();
  return NextResponse.json({ parts });
}

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Partial<AdminPartInput> | null;
  if (!body?.name || !body.reference || !body.category) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }
  if (!VALID_CATEGORIES.includes(body.category as PartCategory)) {
    return NextResponse.json({ error: "invalid_category" }, { status: 400 });
  }

  const part = await addRuntimePart({
    category: body.category as PartCategory,
    name: String(body.name).slice(0, 200),
    reference: String(body.reference).slice(0, 100),
    brand: body.brand ? String(body.brand).slice(0, 100) : undefined,
    model: body.model ? String(body.model).slice(0, 100) : undefined,
    wilaya: body.wilaya ? String(body.wilaya).slice(0, 100) : undefined,
    compatibility: body.compatibility ? String(body.compatibility).slice(0, 300) : undefined,
    quantity: body.quantity ? String(body.quantity).slice(0, 100) : undefined,
    description: body.description ? String(body.description).slice(0, 2000) : "",
    condition: VALID_CONDITIONS.includes(body.condition as PartCondition)
      ? (body.condition as PartCondition)
      : "occasion",
    // Repli sur "draft" (jamais "published") pour toute valeur absente ou
    // non reconnue — une faute de frappe ne doit jamais publier une fiche.
    status: VALID_STATUSES.includes(body.status as PartStatus) ? (body.status as PartStatus) : "draft",
    activity: VALID_ACTIVITIES.includes(body.activity as ListingActivity) ? (body.activity as ListingActivity) : "vente",
    price: body.price ? Number(body.price) : null,
    priceOnRequest: Boolean(body.priceOnRequest),
    photos: Array.isArray(body.photos)
      ? body.photos.map((p) => sanitizeUrl(p)).filter((p): p is string => Boolean(p)).slice(0, 10)
      : [],
    sellerId: typeof body.sellerId === "string" ? body.sellerId : null,
  });

  if (part.status === "published") {
    await notifyNewProduct({ name: part.name, url: `/pieces-industrielles/${part.category}` });
  }

  return NextResponse.json({ ok: true, part });
}
