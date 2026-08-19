import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock setup ──────────────────────────────────────────────────────────────

// Mock Supabase client — tracks all calls for multi-step verification
const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

const mockSupabase = {
  auth: { getUser: mockGetUser },
  from: mockFrom,
  rpc: mockRpc,
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue(mockSupabase),
}));

// Mock generateObject from ai
const mockGenerateObject = vi.fn();
vi.mock("ai", () => ({
  generateObject: (...args: unknown[]) => mockGenerateObject(...args),
  APICallError: class APICallError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "APICallError";
    }
  },
  TypeValidationError: class TypeValidationError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "TypeValidationError";
    }
  },
}));

// Mock openai from @ai-sdk/openai
vi.mock("@ai-sdk/openai", () => ({
  openai: vi.fn(() => "mock-model"),
}));

// Mock prompts
vi.mock("@/lib/prompts", () => ({
  buildPrompt: vi.fn(() => ({ system: "mock-system", user: "mock-user" })),
}));

// Mock llm-schema
vi.mock("@/lib/llm-schema", () => ({
  DiagnosisSchema: { _type: "mock-schema" },
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

const USER_ID = "user-integration-001";
const VALID_USER = { id: USER_ID, email: "integration@example.com" };

const VALID_DIAGNOSIS_RESULT = {
  public_preview: {
    root_cause_summary: "Memory limiter misconfigured causing dropped spans",
    impact_level: "high",
    estimated_waste_or_latency_impact: "15% span loss during peak",
    primary_fault_component: "otel-collector",
    step_one_immediate_fix: {
      title: "Increase memory limit",
      description: "Set memory_limiter check_interval to 1s",
      code_snippet: "memory_limiter:\n  check_interval: 1s",
      language: "yaml",
    },
    topology_nodes: [
      { id: "receiver", label: "OTLP Receiver", status: "healthy" },
      { id: "processor", label: "Memory Limiter", status: "critical" },
    ],
  },
  pro_solution: {
    full_remediation_steps: [
      "Increase memory_limiter limit_mib to 512",
      "Add batch processor with timeout of 5s",
    ],
    production_ready_config:
      "processors:\n  memory_limiter:\n    limit_mib: 512",
    config_language: "yaml",
    prevention_rule: "Alert when collector memory > 80%",
    rollback_safeguard: "Revert to previous config and restart collector",
  },
};

function createRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/diagnose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function setupAuthenticatedUser() {
  mockGetUser.mockResolvedValue({ data: { user: VALID_USER }, error: null });
}

/**
 * Sets up the Supabase mock to track credits and diagnosis inserts.
 * Returns a mutable state object for assertions.
 */
function setupProfileAndDb(options: {
  isPro: boolean;
  initialCredits: number;
}) {
  const state = {
    credits: options.initialCredits,
    insertedDiagnoses: [] as Array<{
      user_id: string;
      category: string;
      input_payload: string;
      public_preview: unknown;
      pro_solution: unknown;
    }>,
    diagnosisCounter: 0,
  };

  mockFrom.mockImplementation((table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: USER_ID,
                  is_pro: options.isPro,
                  credits_remaining: state.credits,
                },
                error: null,
              }),
          }),
        }),
      };
    }
    if (table === "diagnoses") {
      return {
        insert: (row: unknown) => {
          state.insertedDiagnoses.push(row as (typeof state.insertedDiagnoses)[0]);
          state.diagnosisCounter++;
          return {
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: { id: `diag-${String(state.diagnosisCounter).padStart(3, "0")}` },
                  error: null,
                }),
            }),
          };
        },
      };
    }
    return {};
  });

  // Mock the decrement_credit RPC call to actually decrement state
  mockRpc.mockImplementation(() => {
    if (state.credits > 0) {
      state.credits--;
    }
    return Promise.resolve({ error: null });
  });

  return state;
}

// ─── Integration Tests ───────────────────────────────────────────────────────

describe("Integration: Diagnosis Flow", () => {
  let POST: (request: Request) => Promise<Response>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const module = await import("@/app/api/diagnose/route");
    POST = module.POST;
  });

  describe("Full diagnosis flow: submit → process → persist → retrieve", () => {
    it("completes a full diagnosis for a non-Pro user with credits", async () => {
      // Setup: authenticated user, non-Pro with 3 credits
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: false, initialCredits: 3 });
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      // Step 1: Submit diagnosis request
      const response = await POST(
        createRequest({
          category: "otel_pipeline",
          payload: "receivers:\n  otlp:\n    protocols:\n      grpc:",
        })
      );

      // Step 2: Verify response shape
      expect(response.status).toBe(200);
      const json = await response.json();

      expect(json).toHaveProperty("id");
      expect(json.id).toBe("diag-001");
      expect(json).toHaveProperty("public_preview");
      expect(json.public_preview).toEqual(
        VALID_DIAGNOSIS_RESULT.public_preview
      );
      // Non-Pro user: pro_solution must be null
      expect(json).toHaveProperty("pro_solution");
      expect(json.pro_solution).toBeNull();

      // Step 3: Verify DB insert was called with full data
      expect(state.insertedDiagnoses).toHaveLength(1);
      const inserted = state.insertedDiagnoses[0];
      expect(inserted.user_id).toBe(USER_ID);
      expect(inserted.category).toBe("otel_pipeline");
      expect(inserted.input_payload).toBe(
        "receivers:\n  otlp:\n    protocols:\n      grpc:"
      );
      expect(inserted.public_preview).toEqual(
        VALID_DIAGNOSIS_RESULT.public_preview
      );
      // Full pro_solution is stored in DB even for non-Pro users
      expect(inserted.pro_solution).toEqual(
        VALID_DIAGNOSIS_RESULT.pro_solution
      );

      // Step 4: Verify credits were decremented
      expect(mockRpc).toHaveBeenCalledWith("decrement_credit", {
        p_user_id: USER_ID,
      });
      expect(state.credits).toBe(2);
    });

    it("completes a full diagnosis for a Pro user without decrementing credits", async () => {
      // Setup: authenticated Pro user
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: true, initialCredits: 0 });
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      // Submit diagnosis
      const response = await POST(
        createRequest({
          category: "cost_cardinality",
          payload: "metrics with high cardinality labels",
        })
      );

      // Verify success response with full pro_solution
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.id).toBe("diag-001");
      expect(json.public_preview).toEqual(
        VALID_DIAGNOSIS_RESULT.public_preview
      );
      expect(json.pro_solution).toEqual(VALID_DIAGNOSIS_RESULT.pro_solution);

      // Verify DB insert
      expect(state.insertedDiagnoses).toHaveLength(1);

      // Verify credits were NOT decremented for Pro user
      expect(mockRpc).not.toHaveBeenCalled();
      expect(state.credits).toBe(0);
    });
  });

  describe("Paywall enforcement: non-Pro user receives null pro_solution", () => {
    it("stores full pro_solution in DB but returns null in response for non-Pro user", async () => {
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: false, initialCredits: 2 });
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      const response = await POST(
        createRequest({
          category: "latency_trace",
          payload: "high p99 latency in payment service",
        })
      );
      const json = await response.json();

      // API response: pro_solution is null (paywall enforced)
      expect(response.status).toBe(200);
      expect(json.pro_solution).toBeNull();
      expect(json.public_preview).toBeDefined();
      expect(json.public_preview.root_cause_summary).toBeTruthy();

      // DB record: full pro_solution is stored
      expect(state.insertedDiagnoses).toHaveLength(1);
      expect(state.insertedDiagnoses[0].pro_solution).toEqual(
        VALID_DIAGNOSIS_RESULT.pro_solution
      );
      expect(
        state.insertedDiagnoses[0].pro_solution
      ).not.toBeNull();
    });

    it("returns full pro_solution for Pro user (no paywall)", async () => {
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: true, initialCredits: 0 });
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      const response = await POST(
        createRequest({
          category: "slo_burn",
          payload: "SLO alerting too noisy",
        })
      );
      const json = await response.json();

      // API response: pro_solution is included
      expect(response.status).toBe(200);
      expect(json.pro_solution).toEqual(VALID_DIAGNOSIS_RESULT.pro_solution);
      expect(json.pro_solution).not.toBeNull();

      // DB record: same data stored
      expect(state.insertedDiagnoses[0].pro_solution).toEqual(
        VALID_DIAGNOSIS_RESULT.pro_solution
      );
    });
  });

  describe("Credit decrement behavior across multiple diagnoses", () => {
    it("decrements credits from 3 to 0 over 3 diagnoses, then returns 403 on 4th", async () => {
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: false, initialCredits: 3 });
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      const categories = [
        "otel_pipeline",
        "cost_cardinality",
        "latency_trace",
        "slo_burn",
      ] as const;

      // Diagnosis 1: credits 3 → 2
      const response1 = await POST(
        createRequest({
          category: categories[0],
          payload: "payload for diagnosis 1",
        })
      );
      expect(response1.status).toBe(200);
      expect(state.credits).toBe(2);

      // Diagnosis 2: credits 2 → 1
      const response2 = await POST(
        createRequest({
          category: categories[1],
          payload: "payload for diagnosis 2",
        })
      );
      expect(response2.status).toBe(200);
      expect(state.credits).toBe(1);

      // Diagnosis 3: credits 1 → 0
      const response3 = await POST(
        createRequest({
          category: categories[2],
          payload: "payload for diagnosis 3",
        })
      );
      expect(response3.status).toBe(200);
      expect(state.credits).toBe(0);

      // Verify all 3 diagnoses were persisted
      expect(state.insertedDiagnoses).toHaveLength(3);

      // Diagnosis 4: credits are 0, should be blocked with 403
      const response4 = await POST(
        createRequest({
          category: categories[3],
          payload: "payload for diagnosis 4",
        })
      );
      const json4 = await response4.json();

      expect(response4.status).toBe(403);
      expect(json4.error).toBe("credits_exhausted");
      expect(json4.message).toContain("No credits remaining");

      // Verify 4th diagnosis was NOT persisted
      expect(state.insertedDiagnoses).toHaveLength(3);
      // Credits should still be 0 (no further decrement)
      expect(state.credits).toBe(0);
    });

    it("Pro users are never blocked regardless of credits_remaining value", async () => {
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: true, initialCredits: 0 });
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      // Pro user with 0 credits can still run diagnoses
      const response = await POST(
        createRequest({
          category: "otel_pipeline",
          payload: "Pro user payload",
        })
      );

      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.id).toBeDefined();
      expect(json.pro_solution).not.toBeNull();

      // Credits NOT decremented for Pro user
      expect(mockRpc).not.toHaveBeenCalled();
      expect(state.credits).toBe(0);
    });

    it("does not decrement credits when LLM fails mid-flow", async () => {
      setupAuthenticatedUser();
      const state = setupProfileAndDb({ isPro: false, initialCredits: 2 });

      // LLM fails with a timeout
      mockGenerateObject.mockRejectedValue(
        Object.assign(new Error("Request timed out"), { name: "AbortError" })
      );

      const response = await POST(
        createRequest({
          category: "otel_pipeline",
          payload: "payload that will fail",
        })
      );

      expect(response.status).toBe(500);
      const json = await response.json();
      expect(json.error).toBe("diagnosis_failed");

      // Credits must remain unchanged
      expect(mockRpc).not.toHaveBeenCalled();
      expect(state.credits).toBe(2);
      // No diagnosis inserted
      expect(state.insertedDiagnoses).toHaveLength(0);
    });
  });
});
