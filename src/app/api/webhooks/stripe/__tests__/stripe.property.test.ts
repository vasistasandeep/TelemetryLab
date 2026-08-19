import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fc from "fast-check";

/**
 * Property 13: Webhook Signature Verification
 *
 * For any incoming webhook request with an invalid or missing Stripe signature,
 * the webhook handler SHALL reject the request with HTTP 400 status without
 * processing the event body.
 *
 * **Validates: Requirements 10.4, 10.5**
 */

// Mock @/lib/stripe — make constructEvent throw for any invalid signature
vi.mock("@/lib/stripe", () => ({
  stripe: {
    webhooks: {
      constructEvent: vi.fn(() => {
        throw new Error("Invalid signature");
      }),
    },
  },
}));

// Mock @/lib/supabase/admin — track calls to verify no DB changes occur
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => mockSupabase),
}));

const mockSupabase = {
  from: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
};

import { POST } from "../route";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

describe("Property 13: Webhook Signature Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Ensure constructEvent always throws for invalid signatures
    (stripe.webhooks.constructEvent as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error("No signatures found matching the expected signature for payload");
    });
  });

  it("rejects with HTTP 400 for any request with an arbitrary invalid signature string", async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary request body content
        fc.string({ minLength: 1, maxLength: 5000 }),
        // Generate arbitrary signature strings (all invalid)
        fc.string({ minLength: 1, maxLength: 500 }),
        async (body, signature) => {
          const request = new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            headers: {
              "stripe-signature": signature,
              "Content-Type": "application/json",
            },
            body,
          });

          const response = await POST(request);
          const responseBody = await response.json();

          // Assert: response is always 400
          expect(response.status).toBe(400);
          expect(responseBody.error).toBe("invalid_webhook_signature");

          // Assert: Supabase admin client is never used for DB operations
          expect(mockSupabase.from).not.toHaveBeenCalled();
          expect(mockSupabase.update).not.toHaveBeenCalled();
          expect(mockSupabase.eq).not.toHaveBeenCalled();
        }
      ),
      { numRuns: 100 }
    );
  });

  it("rejects with HTTP 400 for any request with a missing signature header", async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary request body content
        fc.string({ minLength: 1, maxLength: 5000 }),
        async (body) => {
          const request = new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              // No stripe-signature header
            },
            body,
          });

          const response = await POST(request);
          const responseBody = await response.json();

          // Assert: response is always 400
          expect(response.status).toBe(400);
          expect(responseBody.error).toBe("invalid_webhook_signature");

          // Assert: constructEvent is never called when signature is missing
          expect(stripe.webhooks.constructEvent).not.toHaveBeenCalled();

          // Assert: Supabase is never called (no event processing)
          expect(mockSupabase.from).not.toHaveBeenCalled();
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 14: Subscription Lifecycle Downgrade
 *
 * For any `customer.subscription.updated` webhook event where the subscription
 * status is `past_due` or `unpaid`, the associated user's profile SHALL have
 * `is_pro` set to false.
 *
 * **Validates: Requirements 15.1**
 */
describe("Property 14: Subscription Lifecycle Downgrade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sets is_pro to false for any customer.subscription.updated event with status past_due or unpaid", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),
        fc.constantFrom("past_due", "unpaid"),
        async (subscriptionId, status) => {
          // Track the update call to profiles
          const mockEq = vi.fn().mockResolvedValue({ data: null, error: null });
          const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq });

          const mockAdminSupabase = {
            from: vi.fn(() => ({
              update: mockUpdate,
            })),
          };

          (createAdminClient as ReturnType<typeof vi.fn>).mockReturnValue(mockAdminSupabase);

          // Mock constructEvent to return a valid subscription.updated event
          const mockEvent = {
            type: "customer.subscription.updated",
            data: {
              object: {
                id: subscriptionId,
                status,
              },
            },
          };

          (stripe.webhooks.constructEvent as ReturnType<typeof vi.fn>).mockReturnValue(mockEvent);

          // Create a request with a valid signature header
          const request = new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            headers: {
              "stripe-signature": "valid_signature_" + subscriptionId,
            },
            body: JSON.stringify({ type: "customer.subscription.updated" }),
          });

          const response = await POST(request);

          // Should succeed with 200
          expect(response.status).toBe(200);

          // Assert supabase.from("profiles") was called
          expect(mockAdminSupabase.from).toHaveBeenCalledWith("profiles");

          // Assert update was called with is_pro: false
          expect(mockUpdate).toHaveBeenCalledWith({ is_pro: false });

          // Assert eq was called with stripe_subscription_id matching the subscription
          expect(mockEq).toHaveBeenCalledWith("stripe_subscription_id", subscriptionId);
        }
      ),
      { numRuns: 100 }
    );
  });
});
