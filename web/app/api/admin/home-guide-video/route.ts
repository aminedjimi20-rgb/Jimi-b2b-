import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import { getHomeGuideVideos, setHomeGuideVideos, type HomeGuideLocale } from "@/lib/homeGuideVideoStore";
import { sanitizeUrl } from "@/lib/sanitize";

const VALID_LOCALES: HomeGuideLocale[] = ["ar", "fr", "en"];

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const videos = await getHomeGuideVideos();
  return NextResponse.json({ videos });
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const patch: Partial<Record<HomeGuideLocale, string | null>> = {};
  for (const locale of VALID_LOCALES) {
    if (locale in body) {
      const raw = body[locale];
      patch[locale] = typeof raw === "string" ? sanitizeUrl(raw) : null;
    }
  }

  const videos = await setHomeGuideVideos(patch);
  return NextResponse.json({ ok: true, videos });
}
