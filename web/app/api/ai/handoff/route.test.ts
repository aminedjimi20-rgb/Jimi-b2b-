import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { isRateLimited } = vi.hoisted(() => ({ isRateLimited: vi.fn(() => false) }));
vi.mock("@/lib/rateLimit", () => ({ isRateLimited }));

const { createHandoffToken } = vi.hoisted(() => ({
  createHandoffToken: vi.fn(async () => ({ token: "abcdef0123", context: null })),
}));
vi.mock("@/lib/handoffTokens", () => ({ createHandoffToken }));

const { POST } = await import("@/app/api/ai/handoff/route");

function postRequest(body: unknown): NextRequest {
  return new NextRequest("https://www.jimi-industrie.com/api/ai/handoff", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  isRateLimited.mockReturnValue(false);
  createHandoffToken.mockClear();
});

describe("POST /api/ai/handoff", () => {
  it("renvoie un jeton en transmettant le chemin de page et le visitorId", async () => {
    const res = await POST(postRequest({ pathname: "/machines/haitian-ma1200-2019", visitorId: "visitor-123" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.token).toBe("abcdef0123");
    expect(createHandoffToken).toHaveBeenCalledWith({
      pathname: "/machines/haitian-ma1200-2019",
      visitorId: "visitor-123",
    });
  });

  it("fonctionne sans visitorId (anonyme)", async () => {
    const res = await POST(postRequest({ pathname: "/contact" }));
    expect(res.status).toBe(200);
    expect(createHandoffToken).toHaveBeenCalledWith({ pathname: "/contact", visitorId: null });
  });

  it("applique la limitation de débit par IP", async () => {
    isRateLimited.mockReturnValue(true);
    const res = await POST(postRequest({ pathname: "/" }));
    expect(res.status).toBe(429);
    expect(createHandoffToken).not.toHaveBeenCalled();
  });
});
