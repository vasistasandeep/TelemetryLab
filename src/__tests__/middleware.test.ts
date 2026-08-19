import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ─── Mock setup ──────────────────────────────────────────────────────────────

const mockGetUser = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
  })),
}));

// Set required env vars
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createRequest(pathname: string): NextRequest {
  const url = new URL(pathname, "http://localhost:3000");
  return new NextRequest(url);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("Middleware Auth Guard (proxy)", () => {
  let proxy: (request: NextRequest) => Promise<Response>;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Dynamically import to get fresh module with mocks applied
    const module = await import("../proxy");
    proxy = module.proxy;
  });

  describe("Unauthenticated access to protected page routes", () => {
    it("redirects to /auth when user is not authenticated on /diagnose", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "No session" },
      });

      const request = createRequest("/diagnose");
      const response = await proxy(request);

      expect(response.status).toBe(307);
      const location = response.headers.get("location");
      expect(location).toBeDefined();
      const redirectUrl = new URL(location!);
      expect(redirectUrl.pathname).toBe("/auth");
      expect(redirectUrl.searchParams.get("redirect")).toBe(
        encodeURIComponent("/diagnose")
      );
    });

    it("redirects to /auth when user is not authenticated on /diagnose/[id]", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "No session" },
      });

      const request = createRequest("/diagnose/abc-123");
      const response = await proxy(request);

      expect(response.status).toBe(307);
      const location = response.headers.get("location");
      const redirectUrl = new URL(location!);
      expect(redirectUrl.pathname).toBe("/auth");
      expect(redirectUrl.searchParams.get("redirect")).toBe(
        encodeURIComponent("/diagnose/abc-123")
      );
    });
  });

  describe("Unauthenticated access to protected API routes", () => {
    it("returns 401 JSON response for unauthenticated /api/diagnose", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "No session" },
      });

      const request = createRequest("/api/diagnose");
      const response = await proxy(request);

      expect(response.status).toBe(401);
      const json = await response.json();
      expect(json.error).toBe("unauthenticated");
      expect(json.message).toContain("sign in");
    });
  });

  describe("Authenticated user pass-through", () => {
    it("passes through for authenticated users on page routes", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "user-123", email: "test@example.com" } },
        error: null,
      });

      const request = createRequest("/diagnose");
      const response = await proxy(request);

      // Should not redirect — returns NextResponse.next() which has status 200
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    });

    it("passes through for authenticated users on API routes", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "user-123", email: "test@example.com" } },
        error: null,
      });

      const request = createRequest("/api/diagnose");
      const response = await proxy(request);

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    });
  });

  describe("Redirect URL preservation", () => {
    it("preserves the full path in the redirect query parameter", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "No session" },
      });

      const request = createRequest("/diagnose/some-id/details");
      const response = await proxy(request);

      expect(response.status).toBe(307);
      const location = response.headers.get("location");
      const redirectUrl = new URL(location!);
      expect(redirectUrl.pathname).toBe("/auth");
      expect(redirectUrl.searchParams.get("redirect")).toBe(
        encodeURIComponent("/diagnose/some-id/details")
      );
    });

    it("encodes special characters in the redirect path", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "No session" },
      });

      const request = createRequest("/diagnose/id-with-special");
      const response = await proxy(request);

      const location = response.headers.get("location");
      const redirectUrl = new URL(location!);
      const redirectParam = redirectUrl.searchParams.get("redirect");
      // The redirect should be URL-encoded
      expect(redirectParam).toBe(
        encodeURIComponent("/diagnose/id-with-special")
      );
    });
  });

  describe("Auth service unavailable", () => {
    it("returns 503 JSON for API routes when auth service throws", async () => {
      mockGetUser.mockRejectedValue(new Error("Service unavailable"));

      const request = createRequest("/api/diagnose");
      const response = await proxy(request);

      expect(response.status).toBe(503);
      const json = await response.json();
      expect(json.error).toBe("auth_service_unavailable");
    });

    it("redirects to /auth/error for page routes when auth service throws", async () => {
      mockGetUser.mockRejectedValue(new Error("Service unavailable"));

      const request = createRequest("/diagnose");
      const response = await proxy(request);

      expect(response.status).toBe(307);
      const location = response.headers.get("location");
      const redirectUrl = new URL(location!);
      expect(redirectUrl.pathname).toBe("/auth/error");
      expect(redirectUrl.searchParams.get("error")).toBe(
        "service_unavailable"
      );
      expect(redirectUrl.searchParams.get("redirect")).toBe("/diagnose");
    });
  });
});
