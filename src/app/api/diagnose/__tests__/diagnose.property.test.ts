import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fc from "fast-check";

/**
 * Property 7: Payload Length Enforcement
 *
 * For any input payload string longer than 10,000 characters, the API route
 * SHALL reject the request with a 400 status, and for any string of 10,000
 * characters or fewer (non-empty), the length check SHALL pass.
 *
 * **Validates: Requirements 14.1**
 */

/**
 * Property 8: Credit Gating Blocks Exhausted Users
 *
 * For any user profile where credits_remaining equals 0 AND is_pro is false,
 * the diagnosis API SHALL reject the request with a 403 status and
 * "credits_exhausted" error.
 *
 * **Validates: Requirements 6.5**
 */

// Mock Supabase client
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

// Mock generateObject from ai SDK
vi.mock("ai", () => ({
  generateObject: vi.fn(),
  APICallError: class APICallError extends Error {},
  TypeValidationError: class TypeValidationError extends Error {},
}));

// Mock @ai-sdk/openai
vi.mock("@ai-sdk/openai", () => ({
  openai: vi.fn(() => "mocked-model"),
}));

import { POST } from "../route";
import { createClient } from "@/lib/supabase/server";
import { generateObject } from "ai";

const mockUser = { id: "user-123", email: "test@example.com" };

const mockProfile = {
  id: "user-123",
  is_pro: false,
  credits_remaining: 10,
};

const mockDiagnosisResult = {
  object: {
    public_preview: {
      root_cause_summary: "Test root cause summary for property testing",
      impact_level: "medium",
      estimated_waste_or_latency_impact: "$100/month",
      primary_fault_component: "test-component",
      step_one_immediate_fix: {
        title: "Fix it",
        description: "Apply the fix",
        code_snippet: "fix: true",
        language: "yaml",
      },
      topology_nodes: [
        { id: "node-1", label: "Service A", status: "healthy" },
        { id: "node-2", label: "Service B", status: "critical" },
      ],
    },
    pro_solution: {
      full_remediation_steps: ["Step 1", "Step 2"],
      production_ready_config: "config: true",
      config_language: "yaml",
      prevention_rule: "Monitor it",
      rollback_safeguard: "Revert config",
    },
  },
};

function createMockRequest(body: Record<string, unknown>): Request {
  return new Request("http://localhost:3000/api/diagnose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function setupMocks() {
  const mockSupabase = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: mockUser },
        error: null,
      }),
    },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({
      data: mockProfile,
      error: null,
    }),
    insert: vi.fn().mockReturnThis(),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  };

  // Chain `from("profiles").select(...).eq(...).single()` returns profile
  mockSupabase.from = vi.fn((table: string) => {
    if (table === "profiles") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: mockProfile,
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "diagnoses") {
      return {
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: "diag-001" },
              error: null,
            }),
          }),
        }),
      };
    }
    return mockSupabase;
  });

  (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockSupabase);
  (generateObject as ReturnType<typeof vi.fn>).mockResolvedValue(mockDiagnosisResult);
}

describe("Property 7: Payload Length Enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMocks();
  });

  it("rejects any payload string longer than 10,000 characters with 400 status and 'invalid_input' error", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 10001, maxLength: 20000 }),
        fc.constantFrom("otel_pipeline", "cost_cardinality", "latency_trace", "slo_burn"),
        async (oversizedPayload, category) => {
          const request = createMockRequest({ category, payload: oversizedPayload });
          const response = await POST(request);
          const body = await response.json();

          expect(response.status).toBe(400);
          expect(body.error).toBe("invalid_input");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("passes the length check for any non-empty payload string of 10,000 characters or fewer", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 10000 }),
        fc.constantFrom("otel_pipeline", "cost_cardinality", "latency_trace", "slo_burn"),
        async (validPayload, category) => {
          const request = createMockRequest({ category, payload: validPayload });
          const response = await POST(request);
          const body = await response.json();

          // The request should NOT be rejected due to length.
          // It may succeed (200) or fail for other reasons, but NOT 400 with length message.
          if (response.status === 400) {
            // If it's 400, it must NOT be because of the length check
            expect(body.message).not.toMatch(/exceeds maximum length/i);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 11: Credit Safety on LLM Failure
 *
 * For any LLM call that results in a timeout, schema validation failure,
 * or network error, the user's credits_remaining SHALL remain unchanged
 * from its value before the request (i.e. supabase.rpc is NEVER called).
 *
 * **Validates: Requirements 14.2**
 */
describe("Property 11: Credit Safety on LLM Failure", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("does not decrement credits when LLM fails with any error type", async () => {
    // Import the mocked error classes from the ai mock
    const { APICallError, TypeValidationError } = await import("ai");

    // Define the error types that generateObject can throw
    const abortError = Object.assign(new Error("Request timed out"), { name: "AbortError" });
    const typeValidationError = new TypeValidationError({
      message: "Schema validation failed",
      value: {},
      cause: new Error("Invalid shape"),
    });
    const apiCallError = new APICallError({
      message: "Network error: connection refused",
      url: "https://api.openai.com/v1/chat/completions",
      requestBodyValues: {},
      statusCode: 503,
      responseHeaders: undefined,
      responseBody: undefined,
      cause: undefined,
      isRetryable: true,
    });

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(
          "otel_pipeline",
          "cost_cardinality",
          "latency_trace",
          "slo_burn"
        ),
        fc.string({ minLength: 1, maxLength: 10000 }).filter(s => s.trim().length > 0),
        fc.constantFrom(abortError, typeValidationError, apiCallError),
        fc.integer({ min: 1, max: 100 }),
        async (category, payload, errorToThrow, initialCredits) => {
          // Setup mocks with a non-Pro user that has credits > 0
          const profileWithCredits = {
            id: "user-123",
            is_pro: false,
            credits_remaining: initialCredits,
          };

          const mockRpc = vi.fn().mockResolvedValue({ data: null, error: null });

          const mockSupabase = {
            auth: {
              getUser: vi.fn().mockResolvedValue({
                data: { user: mockUser },
                error: null,
              }),
            },
            from: vi.fn((table: string) => {
              if (table === "profiles") {
                return {
                  select: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: profileWithCredits,
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              if (table === "diagnoses") {
                return {
                  insert: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: { id: "diag-001" },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              return {};
            }),
            rpc: mockRpc,
          };

          (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockSupabase
          );

          // Mock generateObject to throw the given error
          (generateObject as ReturnType<typeof vi.fn>).mockRejectedValue(
            errorToThrow
          );

          const request = createMockRequest({ category, payload });
          const response = await POST(request);
          const body = await response.json();

          // Assert response is 500 with "diagnosis_failed" error
          expect(response.status).toBe(500);
          expect(body.error).toBe("diagnosis_failed");

          // Assert supabase.rpc was NEVER called (credits NOT decremented)
          expect(mockRpc).not.toHaveBeenCalled();
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 8: Credit Gating Blocks Exhausted Users
 *
 * For any user profile where credits_remaining equals 0 AND is_pro is false,
 * the diagnosis API SHALL reject the request with a 403 status and
 * "credits_exhausted" error. The LLM (generateObject) SHALL NOT be invoked.
 *
 * **Validates: Requirements 6.5**
 */
describe("Property 8: Credit Gating Blocks Exhausted Users", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rejects with 403 and 'credits_exhausted' for any valid request when user has 0 credits and is not Pro", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(
          "otel_pipeline",
          "cost_cardinality",
          "latency_trace",
          "slo_burn"
        ),
        fc.string({ minLength: 1, maxLength: 10000 }).filter(s => s.trim().length > 0),
        async (category, payload) => {
          // Setup mocks with credits_remaining = 0 and is_pro = false
          const exhaustedProfile = {
            id: "user-123",
            is_pro: false,
            credits_remaining: 0,
          };

          const mockSupabase = {
            auth: {
              getUser: vi.fn().mockResolvedValue({
                data: { user: mockUser },
                error: null,
              }),
            },
            from: vi.fn((table: string) => {
              if (table === "profiles") {
                return {
                  select: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: exhaustedProfile,
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              if (table === "diagnoses") {
                return {
                  insert: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: { id: "diag-001" },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              return {};
            }),
            rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
          };

          (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockSupabase
          );

          const request = createMockRequest({ category, payload });
          const response = await POST(request);
          const body = await response.json();

          // Assert 403 status with credits_exhausted error
          expect(response.status).toBe(403);
          expect(body.error).toBe("credits_exhausted");

          // Assert generateObject (LLM) was NEVER called
          expect(generateObject).not.toHaveBeenCalled();
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 10: Credit Decrement Invariant
 *
 * For any non-Pro user with credits_remaining > 0 who completes a successful
 * diagnosis, their credits_remaining SHALL decrease by exactly 1.
 * We verify this by asserting the RPC `decrement_credit` is called exactly once
 * with the correct userId.
 *
 * **Validates: Requirements 7.5**
 */
describe("Property 10: Credit Decrement Invariant", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("calls decrement_credit RPC exactly once with the correct userId for non-Pro users with credits > 0", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 100 }),
        fc.constantFrom(
          "otel_pipeline",
          "cost_cardinality",
          "latency_trace",
          "slo_burn"
        ),
        fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0),
        async (creditsRemaining, category, payload) => {
          const nonProProfile = {
            id: "user-123",
            is_pro: false,
            credits_remaining: creditsRemaining,
          };

          const mockRpc = vi.fn().mockResolvedValue({ data: null, error: null });

          const mockSupabase = {
            auth: {
              getUser: vi.fn().mockResolvedValue({
                data: { user: mockUser },
                error: null,
              }),
            },
            from: vi.fn((table: string) => {
              if (table === "profiles") {
                return {
                  select: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: nonProProfile,
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              if (table === "diagnoses") {
                return {
                  insert: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: { id: "diag-001" },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              return {};
            }),
            rpc: mockRpc,
          };

          (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockSupabase
          );
          (generateObject as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockDiagnosisResult
          );

          const request = createMockRequest({ category, payload });
          const response = await POST(request);

          // Successful diagnosis should return 200
          expect(response.status).toBe(200);

          // decrement_credit RPC must be called exactly once with correct user ID
          expect(mockRpc).toHaveBeenCalledTimes(1);
          expect(mockRpc).toHaveBeenCalledWith("decrement_credit", {
            p_user_id: "user-123",
          });
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 16: Category Enum Validation
 *
 * For any string value submitted as a diagnosis category, the system SHALL accept
 * it only if it is one of: `otel_pipeline`, `cost_cardinality`, `latency_trace`,
 * `slo_burn`. All other values SHALL be rejected.
 *
 * **Validates: Requirements 13.3**
 */
describe("Property 16: Category Enum Validation", () => {
  const validCategories = [
    "otel_pipeline",
    "cost_cardinality",
    "latency_trace",
    "slo_burn",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    setupMocks();
  });

  it("rejects any string NOT in the valid category set with 400 status", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string().filter((s) => !validCategories.includes(s)),
        async (invalidCategory) => {
          const request = createMockRequest({
            category: invalidCategory,
            payload: "some valid payload content",
          });
          const response = await POST(request);
          const body = await response.json();

          expect(response.status).toBe(400);
          expect(body.error).toBe("invalid_input");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("does NOT return 400 due to category validation for any valid category", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...validCategories),
        async (validCategory) => {
          const request = createMockRequest({
            category: validCategory,
            payload: "some valid payload content",
          });
          const response = await POST(request);
          const body = await response.json();

          // A valid category should never be rejected with "Invalid or missing category"
          if (response.status === 400) {
            expect(body.message).not.toMatch(/invalid or missing category/i);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 12: Paywall Enforcement Based on Pro Status
 *
 * For any diagnosis result and any authenticated user, the API response SHALL
 * include `pro_solution` as non-null if and only if the user's profile has
 * `is_pro` set to true. If `is_pro` is false, `pro_solution` SHALL always be null.
 *
 * **Validates: Requirements 8.1, 8.2**
 */
describe("Property 12: Paywall Enforcement Based on Pro Status", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns pro_solution as null for any non-Pro user (is_pro: false) with available credits", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(
          "otel_pipeline",
          "cost_cardinality",
          "latency_trace",
          "slo_burn"
        ),
        fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0),
        fc.integer({ min: 1, max: 100 }),
        async (category, payload, credits) => {
          const nonProProfile = {
            id: "user-123",
            is_pro: false,
            credits_remaining: credits,
          };

          const mockSupabase = {
            auth: {
              getUser: vi.fn().mockResolvedValue({
                data: { user: mockUser },
                error: null,
              }),
            },
            from: vi.fn((table: string) => {
              if (table === "profiles") {
                return {
                  select: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: nonProProfile,
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              if (table === "diagnoses") {
                return {
                  insert: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: { id: "diag-001" },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              return {};
            }),
            rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
          };

          (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockSupabase
          );
          (generateObject as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockDiagnosisResult
          );

          const request = createMockRequest({ category, payload });
          const response = await POST(request);
          const body = await response.json();

          // Non-Pro user: response should succeed and pro_solution should be null
          expect(response.status).toBe(200);
          expect(body.pro_solution).toBeNull();
          expect(body.public_preview).not.toBeNull();
        }
      ),
      { numRuns: 100 }
    );
  });

  it("returns pro_solution as a non-null object for any Pro user (is_pro: true)", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(
          "otel_pipeline",
          "cost_cardinality",
          "latency_trace",
          "slo_burn"
        ),
        fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0),
        async (category, payload) => {
          const proProfile = {
            id: "user-123",
            is_pro: true,
            credits_remaining: 0, // Pro users don't need credits
          };

          const mockSupabase = {
            auth: {
              getUser: vi.fn().mockResolvedValue({
                data: { user: mockUser },
                error: null,
              }),
            },
            from: vi.fn((table: string) => {
              if (table === "profiles") {
                return {
                  select: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: proProfile,
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              if (table === "diagnoses") {
                return {
                  insert: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      single: vi.fn().mockResolvedValue({
                        data: { id: "diag-002" },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              return {};
            }),
            rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
          };

          (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockSupabase
          );
          (generateObject as ReturnType<typeof vi.fn>).mockResolvedValue(
            mockDiagnosisResult
          );

          const request = createMockRequest({ category, payload });
          const response = await POST(request);
          const body = await response.json();

          // Pro user: response should succeed and pro_solution should be non-null
          expect(response.status).toBe(200);
          expect(body.pro_solution).not.toBeNull();
          expect(body.pro_solution).toEqual(
            expect.objectContaining({
              full_remediation_steps: expect.any(Array),
              production_ready_config: expect.any(String),
              config_language: expect.any(String),
              prevention_rule: expect.any(String),
              rollback_safeguard: expect.any(String),
            })
          );
          expect(body.public_preview).not.toBeNull();
        }
      ),
      { numRuns: 100 }
    );
  });
});
