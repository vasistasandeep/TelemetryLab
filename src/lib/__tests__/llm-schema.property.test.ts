import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { DiagnosisSchema } from "../llm-schema";

/**
 * Property 9: DiagnosisSchema Validation
 *
 * For any object conforming to the DiagnosisSchema structure (valid public_preview
 * with all required fields and valid pro_solution with all required fields),
 * Zod validation SHALL pass. For any object missing required fields or containing
 * invalid enum values, validation SHALL fail.
 *
 * **Validates: Requirements 7.2, 7.3**
 */

// --- Arbitraries for valid schema objects ---

const validStatusArb = fc.constantFrom("healthy", "warning", "critical");

const validTopologyNodeArb = fc.record({
  id: fc.string({ minLength: 1 }),
  label: fc.string({ minLength: 1 }),
  status: validStatusArb,
});

const validImpactLevelArb = fc.constantFrom("low", "medium", "high", "critical");

const validStepOneArb = fc.record({
  title: fc.string({ minLength: 1 }),
  description: fc.string({ minLength: 1 }),
  code_snippet: fc.option(fc.string(), { nil: undefined }),
  language: fc.option(fc.string(), { nil: undefined }),
});

const validPublicPreviewArb = fc.record({
  root_cause_summary: fc.string({ minLength: 10 }),
  impact_level: validImpactLevelArb,
  estimated_waste_or_latency_impact: fc.string({ minLength: 1 }),
  primary_fault_component: fc.string({ minLength: 1 }),
  step_one_immediate_fix: validStepOneArb,
  topology_nodes: fc.array(validTopologyNodeArb, { minLength: 2, maxLength: 8 }),
});

const validConfigLanguageArb = fc.constantFrom("yaml", "promql", "json", "toml", "hcl");

const validProSolutionArb = fc.record({
  full_remediation_steps: fc.array(fc.string({ minLength: 1 }), { minLength: 2, maxLength: 10 }),
  production_ready_config: fc.string({ minLength: 1 }),
  config_language: validConfigLanguageArb,
  prevention_rule: fc.string({ minLength: 1 }),
  rollback_safeguard: fc.string({ minLength: 1 }),
});

const validDiagnosisArb = fc.record({
  public_preview: validPublicPreviewArb,
  pro_solution: validProSolutionArb,
});

describe("Property 9: DiagnosisSchema Validation", () => {
  it("valid objects conforming to DiagnosisSchema always pass Zod validation", () => {
    fc.assert(
      fc.property(validDiagnosisArb, (diagnosis) => {
        const result = DiagnosisSchema.safeParse(diagnosis);
        expect(result.success).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with missing required public_preview fields fail validation", () => {
    // Generate objects missing one or more required public_preview fields
    const missingFieldArb = fc.constantFrom(
      "root_cause_summary",
      "impact_level",
      "estimated_waste_or_latency_impact",
      "primary_fault_component",
      "step_one_immediate_fix",
      "topology_nodes"
    );

    fc.assert(
      fc.property(
        validDiagnosisArb,
        missingFieldArb,
        (diagnosis, fieldToRemove) => {
          const invalid = {
            ...diagnosis,
            public_preview: { ...diagnosis.public_preview },
          };
          delete (invalid.public_preview as Record<string, unknown>)[fieldToRemove];

          const result = DiagnosisSchema.safeParse(invalid);
          expect(result.success).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("objects with missing required pro_solution fields fail validation", () => {
    const missingFieldArb = fc.constantFrom(
      "full_remediation_steps",
      "production_ready_config",
      "config_language",
      "prevention_rule",
      "rollback_safeguard"
    );

    fc.assert(
      fc.property(
        validDiagnosisArb,
        missingFieldArb,
        (diagnosis, fieldToRemove) => {
          const invalid = {
            ...diagnosis,
            pro_solution: { ...diagnosis.pro_solution },
          };
          delete (invalid.pro_solution as Record<string, unknown>)[fieldToRemove];

          const result = DiagnosisSchema.safeParse(invalid);
          expect(result.success).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("objects with invalid impact_level enum values fail validation", () => {
    const invalidEnumArb = fc
      .string({ minLength: 1 })
      .filter((s) => !["low", "medium", "high", "critical"].includes(s));

    fc.assert(
      fc.property(validDiagnosisArb, invalidEnumArb, (diagnosis, invalidEnum) => {
        const invalid = {
          ...diagnosis,
          public_preview: {
            ...diagnosis.public_preview,
            impact_level: invalidEnum,
          },
        };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with invalid config_language enum values fail validation", () => {
    const invalidEnumArb = fc
      .string({ minLength: 1 })
      .filter((s) => !["yaml", "promql", "json", "toml", "hcl"].includes(s));

    fc.assert(
      fc.property(validDiagnosisArb, invalidEnumArb, (diagnosis, invalidEnum) => {
        const invalid = {
          ...diagnosis,
          pro_solution: {
            ...diagnosis.pro_solution,
            config_language: invalidEnum,
          },
        };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with root_cause_summary shorter than 10 characters fail validation", () => {
    const shortStringArb = fc.string({ minLength: 0, maxLength: 9 });

    fc.assert(
      fc.property(validDiagnosisArb, shortStringArb, (diagnosis, shortStr) => {
        const invalid = {
          ...diagnosis,
          public_preview: {
            ...diagnosis.public_preview,
            root_cause_summary: shortStr,
          },
        };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with fewer than 2 topology_nodes fail validation", () => {
    // zero or one topology node
    const tooFewNodesArb = fc.array(validTopologyNodeArb, { minLength: 0, maxLength: 1 });

    fc.assert(
      fc.property(validDiagnosisArb, tooFewNodesArb, (diagnosis, fewNodes) => {
        const invalid = {
          ...diagnosis,
          public_preview: {
            ...diagnosis.public_preview,
            topology_nodes: fewNodes,
          },
        };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with fewer than 2 full_remediation_steps fail validation", () => {
    // zero or one step
    const tooFewStepsArb = fc.array(fc.string({ minLength: 1 }), { minLength: 0, maxLength: 1 });

    fc.assert(
      fc.property(validDiagnosisArb, tooFewStepsArb, (diagnosis, fewSteps) => {
        const invalid = {
          ...diagnosis,
          pro_solution: {
            ...diagnosis.pro_solution,
            full_remediation_steps: fewSteps,
          },
        };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with missing public_preview entirely fail validation", () => {
    fc.assert(
      fc.property(validDiagnosisArb, (diagnosis) => {
        const invalid = { pro_solution: diagnosis.pro_solution };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("objects with missing pro_solution entirely fail validation", () => {
    fc.assert(
      fc.property(validDiagnosisArb, (diagnosis) => {
        const invalid = { public_preview: diagnosis.public_preview };

        const result = DiagnosisSchema.safeParse(invalid);
        expect(result.success).toBe(false);
      }),
      { numRuns: 100 }
    );
  });
});
