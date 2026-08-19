import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock setup ──────────────────────────────────────────────────────────────

// Mock Stripe
const mockConstructEvent = vi.fn();
vi.mock("@/lib/stripe", () => ({
  stripe: {
    webhooks: {
      constructEvent: (...args: unknown[]) => mockConstructEvent(...args),
    },
  },
}));

// Mock Supabase admin client
const mockUpdate = vi.fn();
const mockEq = vi.fn();

const mockSupabase = {
  from: vi.fn(() => ({
    update: (data: unknown) => {
      mockUpdate(data);
      return {
        eq: (field: string, value: string) => {
          mockEq(field, value);
          return Promise.resolve({ error: null });
        },
      };
    },
  })),
};

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => mockSupabase),
}));

// Mock api-errors (let the real implementation handle response shapes)
vi.mock("@/lib/api-errors", () => ({
  invalidWebhookSignature: vi.fn((context?: Record<string, unknown>) => {
    return new Response(
      JSON.stringify({
        error: "invalid_webhook_signature",
        message: "Webhook signature verification failed",
        ...context,
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }),
  internalError: vi.fn((message?: string) => {
    return new Response(
      JSON.stringify({ error: "internal_error", message: message || "An unexpected error occurred" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }),
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createWebhookRequest(body: string, signature?: string): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (signature) {
    headers["stripe-signature"] = signature;
  }
  return new Request("http://localhost:3000/api/webhooks/stripe", {
    method: "POST",
    headers,
    body,
  });
}

function createStripeEvent(type: string, dataObject: unknown) {
  return {
    type,
    data: { object: dataObject },
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("POST /api/webhooks/stripe", () => {
  let POST: (request: Request) => Promise<Response>;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Set env var for webhook secret
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
    const module = await import("../route");
    POST = module.POST;
  });

  describe("Signature Verification", () => {
    it("returns 400 when stripe-signature header is missing", async () => {
      const request = createWebhookRequest('{"type":"test"}');

      const response = await POST(request);

      expect(response.status).toBe(400);
      const json = await response.json();
      expect(json.error).toBe("invalid_webhook_signature");
    });

    it("returns 400 when signature verification throws an error", async () => {
      mockConstructEvent.mockImplementation(() => {
        throw new Error("Webhook signature verification failed. No signatures found matching the expected signature.");
      });

      const request = createWebhookRequest('{"type":"test"}', "invalid_sig");

      const response = await POST(request);

      expect(response.status).toBe(400);
      const json = await response.json();
      expect(json.error).toBe("invalid_webhook_signature");
    });

    it("does not process the event body when signature is invalid", async () => {
      mockConstructEvent.mockImplementation(() => {
        throw new Error("Invalid signature");
      });

      const request = createWebhookRequest('{"type":"checkout.session.completed"}', "bad_sig");

      await POST(request);

      expect(mockSupabase.from).not.toHaveBeenCalled();
    });
  });

  describe("checkout.session.completed", () => {
    it("updates profile to pro with stripe IDs when userId metadata exists", async () => {
      const session = {
        id: "cs_test_123",
        customer: "cus_abc123",
        subscription: "sub_xyz789",
        metadata: { userId: "user-001" },
      };
      mockConstructEvent.mockReturnValue(createStripeEvent("checkout.session.completed", session));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.received).toBe(true);

      expect(mockSupabase.from).toHaveBeenCalledWith("profiles");
      expect(mockUpdate).toHaveBeenCalledWith({
        is_pro: true,
        stripe_customer_id: "cus_abc123",
        stripe_subscription_id: "sub_xyz789",
      });
      expect(mockEq).toHaveBeenCalledWith("id", "user-001");
    });

    it("returns 400 when session metadata is missing userId", async () => {
      const session = {
        id: "cs_test_456",
        customer: "cus_abc123",
        subscription: "sub_xyz789",
        metadata: {},
      };
      mockConstructEvent.mockReturnValue(createStripeEvent("checkout.session.completed", session));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(400);
      const json = await response.json();
      expect(json.error).toBe("missing_metadata");
    });
  });

  describe("customer.subscription.deleted", () => {
    it("sets is_pro to false for the subscription", async () => {
      const subscription = { id: "sub_xyz789" };
      mockConstructEvent.mockReturnValue(createStripeEvent("customer.subscription.deleted", subscription));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.received).toBe(true);

      expect(mockSupabase.from).toHaveBeenCalledWith("profiles");
      expect(mockUpdate).toHaveBeenCalledWith({ is_pro: false });
      expect(mockEq).toHaveBeenCalledWith("stripe_subscription_id", "sub_xyz789");
    });
  });

  describe("customer.subscription.updated", () => {
    it("sets is_pro to false when subscription status is past_due", async () => {
      const subscription = { id: "sub_xyz789", status: "past_due" };
      mockConstructEvent.mockReturnValue(createStripeEvent("customer.subscription.updated", subscription));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(mockSupabase.from).toHaveBeenCalledWith("profiles");
      expect(mockUpdate).toHaveBeenCalledWith({ is_pro: false });
      expect(mockEq).toHaveBeenCalledWith("stripe_subscription_id", "sub_xyz789");
    });

    it("sets is_pro to false when subscription status is unpaid", async () => {
      const subscription = { id: "sub_xyz789", status: "unpaid" };
      mockConstructEvent.mockReturnValue(createStripeEvent("customer.subscription.updated", subscription));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(mockSupabase.from).toHaveBeenCalledWith("profiles");
      expect(mockUpdate).toHaveBeenCalledWith({ is_pro: false });
      expect(mockEq).toHaveBeenCalledWith("stripe_subscription_id", "sub_xyz789");
    });

    it("does not update profile when subscription status is active", async () => {
      const subscription = { id: "sub_xyz789", status: "active" };
      mockConstructEvent.mockReturnValue(createStripeEvent("customer.subscription.updated", subscription));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe("Unknown event types", () => {
    it("returns 200 and acknowledges unknown event types gracefully", async () => {
      mockConstructEvent.mockReturnValue(createStripeEvent("invoice.paid", { id: "inv_123" }));

      const request = createWebhookRequest('{}', "valid_sig");
      const response = await POST(request);

      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.received).toBe(true);
    });

    it("does not modify the database for unknown event types", async () => {
      mockConstructEvent.mockReturnValue(createStripeEvent("payment_intent.succeeded", { id: "pi_123" }));

      const request = createWebhookRequest('{}', "valid_sig");
      await POST(request);

      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });
});
