import { describe, it, expect, vi, beforeEach } from "vitest";
import { APICallError } from "ai";

// ─── Mock setup ──────────────────────────────────────────────────────────────

// Mock Supabase client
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

const VALID_USER = { id: "user-123", email: "test@example.com" };

const VALID_PROFILE = {
  id: "user-123",
  is_pro: false,
  credits_remaining: 3,
};

const PRO_PROFILE = {
  id: "user-123",
  is_pro: true,
  credits_remaining: 0,
};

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
    production_ready_config: "processors:\n  memory_limiter:\n    limit_mib: 512",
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

function setupProfile(profile: typeof VALID_PROFILE | typeof PRO_PROFILE) {
  mockFrom.mockImplementation((table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            single: () => Promise.resolve({ data: profile, error: null }),
          }),
        }),
      };
    }
    if (table === "diagnoses") {
      return {
        insert: () => ({
          select: () => ({
            single: () =>
              Promise.resolve({ data: { id: "diag-001" }, error: null }),
          }),
        }),
      };
    }
    return {};
  });
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("POST /api/diagnose", () => {
  let POST: (request: Request) => Promise<Response>;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Dynamically import the route handler to get fresh module with mocks
    const module = await import("../route");
    POST = module.POST;
  });

  describe("Input Validation", () => {
    it("returns 400 for invalid/missing category", async () => {
      setupAuthenticatedUser();
      setupProfile(VALID_PROFILE);

      const response = await POST(
        createRequest({ category: "invalid_category", payload: "some data" })
      );
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("invalid_input");
      expect(json.message).toContain("category");
    });

    it("returns 400 for missing category field", async () => {
      setupAuthenticatedUser();
      setupProfile(VALID_PROFILE);

      const response = await POST(createRequest({ payload: "some data" }));
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("invalid_input");
    });

    it("returns 400 for empty payload", async () => {
      setupAuthenticatedUser();
      setupProfile(VALID_PROFILE);

      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: "" })
      );
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("invalid_input");
      expect(json.message).toContain("empty");
    });

    it("returns 400 for payload exceeding 10,000 characters", async () => {
      setupAuthenticatedUser();
      setupProfile(VALID_PROFILE);

      const oversizedPayload = "x".repeat(10_001);
      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: oversizedPayload })
      );
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("invalid_input");
      expect(json.message).toContain("maximum length");
    });
  });

  describe("Authentication", () => {
    it("returns 401 for unauthenticated user", async () => {
      mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: "Not authenticated" } });

      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: "some data" })
      );
      const json = await response.json();

      expect(response.status).toBe(401);
      expect(json.error).toBe("unauthenticated");
    });
  });

  describe("Credit Check", () => {
    it("returns 403 for non-Pro user with 0 credits", async () => {
      setupAuthenticatedUser();
      const exhaustedProfile = { ...VALID_PROFILE, credits_remaining: 0 };
      setupProfile(exhaustedProfile);

      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: "some data" })
      );
      const json = await response.json();

      expect(response.status).toBe(403);
      expect(json.error).toBe("credits_exhausted");
      expect(json.message).toContain("No credits remaining");
    });
  });

  describe("Pro Solution Filtering", () => {
    it("returns pro_solution as null for non-Pro user on successful diagnosis", async () => {
      setupAuthenticatedUser();
      setupProfile(VALID_PROFILE);
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });
      mockRpc.mockResolvedValue({ error: null });

      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: "receivers:\n  otlp:" })
      );
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.pro_solution).toBeNull();
      expect(json.public_preview).toEqual(VALID_DIAGNOSIS_RESULT.public_preview);
      expect(json.id).toBe("diag-001");
    });

    it("returns full pro_solution for Pro user on successful diagnosis", async () => {
      setupAuthenticatedUser();
      setupProfile(PRO_PROFILE);
      mockGenerateObject.mockResolvedValue({ object: VALID_DIAGNOSIS_RESULT });

      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: "receivers:\n  otlp:" })
      );
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.pro_solution).toEqual(VALID_DIAGNOSIS_RESULT.pro_solution);
      expect(json.public_preview).toEqual(VALID_DIAGNOSIS_RESULT.public_preview);
    });
  });

  describe("LLM Failure - Credit Safety", () => {
    it("returns 500 and does NOT decrement credits when LLM fails", async () => {
      setupAuthenticatedUser();
      setupProfile(VALID_PROFILE);

      // Simulate LLM provider error
      const { APICallError: MockAPICallError } = await import("ai");
      mockGenerateObject.mockRejectedValue(
        new MockAPICallError("Provider unavailable")
      );

      const response = await POST(
        createRequest({ category: "otel_pipeline", payload: "receivers:\n  otlp:" })
      );
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("diagnosis_failed");
      // Credits should NOT be decremented
      expect(mockRpc).not.toHaveBeenCalled();
    });
  });
});
