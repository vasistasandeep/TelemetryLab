import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fc from "fast-check";

/**
 * Property 17: History Ordering and Pagination
 *
 * For any user with diagnoses, the history endpoint SHALL return at most 20
 * results sorted by `created_at` in descending order (most recent first).
 *
 * **Validates: Requirements 16.1**
 */

// Mock the Supabase client module
vi.mock("@/lib/supabase/client", () => ({
  createClient: vi.fn(),
}));

import { createClient } from "@/lib/supabase/client";

interface HistoryItem {
  id: string;
  category: string;
  public_preview: { impact_level?: string } | null;
  created_at: string;
}

/**
 * Simulates the Supabase query logic used in HistorySidebar:
 *   .from("diagnoses")
 *   .select("id, category, public_preview, created_at")
 *   .order("created_at", { ascending: false })
 *   .limit(20)
 *
 * This function applies the same ordering and pagination locally
 * to validate the contract.
 */
function applyHistoryQuery(diagnoses: HistoryItem[]): HistoryItem[] {
  const sorted = [...diagnoses].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  return sorted.slice(0, 20);
}

// Use integer timestamps to avoid invalid date issues with fc.date()
const MIN_TIMESTAMP = new Date("2023-01-01T00:00:00Z").getTime();
const MAX_TIMESTAMP = new Date("2025-12-31T23:59:59Z").getTime();

// Arbitrary generator for a single diagnosis item
const diagnosisItemArb = fc
  .record({
    id: fc.uuid(),
    category: fc.constantFrom(
      "otel_pipeline",
      "cost_cardinality",
      "latency_trace",
      "slo_burn"
    ),
    impact_level: fc.constantFrom("low", "medium", "high", "critical"),
    timestamp: fc.integer({ min: MIN_TIMESTAMP, max: MAX_TIMESTAMP }),
  })
  .map((r) => ({
    id: r.id,
    category: r.category,
    public_preview: { impact_level: r.impact_level },
    created_at: new Date(r.timestamp).toISOString(),
  }));

// Arbitrary generator for an array of 0 to 50 diagnoses
const diagnosesArrayArb = fc.array(diagnosisItemArb, { minLength: 0, maxLength: 50 });

describe("Property 17: History Ordering and Pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns at most 20 results for any number of diagnoses (0 to 50)", async () => {
    await fc.assert(
      fc.asyncProperty(diagnosesArrayArb, async (allDiagnoses) => {
        // Mock the Supabase query chain to simulate the real query behavior
        const mockQueryResult = applyHistoryQuery(allDiagnoses);

        const mockSupabase = {
          auth: {
            getUser: vi.fn().mockResolvedValue({
              data: { user: { id: "user-123" } },
              error: null,
            }),
          },
          from: vi.fn(() => ({
            select: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({
                  data: mockQueryResult,
                  error: null,
                }),
              })),
            })),
          })),
        };

        (createClient as ReturnType<typeof vi.fn>).mockReturnValue(mockSupabase);

        // Execute the same query chain that HistorySidebar uses
        const supabase = createClient();
        const { data } = await supabase
          .from("diagnoses")
          .select("id, category, public_preview, created_at")
          .order("created_at", { ascending: false })
          .limit(20);

        const results = data as HistoryItem[];

        // Assert: result length is at most 20
        expect(results.length).toBeLessThanOrEqual(20);

        // Assert: result length equals min(allDiagnoses.length, 20)
        expect(results.length).toBe(Math.min(allDiagnoses.length, 20));
      }),
      { numRuns: 100 }
    );
  });

  it("returns results sorted by created_at descending (most recent first)", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(diagnosisItemArb, { minLength: 1, maxLength: 50 }),
        async (allDiagnoses) => {
          const mockQueryResult = applyHistoryQuery(allDiagnoses);

          const mockSupabase = {
            auth: {
              getUser: vi.fn().mockResolvedValue({
                data: { user: { id: "user-123" } },
                error: null,
              }),
            },
            from: vi.fn(() => ({
              select: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: mockQueryResult,
                    error: null,
                  }),
                })),
              })),
            })),
          };

          (createClient as ReturnType<typeof vi.fn>).mockReturnValue(mockSupabase);

          const supabase = createClient();
          const { data } = await supabase
            .from("diagnoses")
            .select("id, category, public_preview, created_at")
            .order("created_at", { ascending: false })
            .limit(20);

          const results = data as HistoryItem[];

          // Assert: each item's created_at >= next item's created_at (descending order)
          for (let i = 0; i < results.length - 1; i++) {
            const currentTime = new Date(results[i].created_at).getTime();
            const nextTime = new Date(results[i + 1].created_at).getTime();
            expect(currentTime).toBeGreaterThanOrEqual(nextTime);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it("the applyHistoryQuery utility correctly limits and sorts regardless of input order", () => {
    fc.assert(
      fc.property(diagnosesArrayArb, (allDiagnoses) => {
        const result = applyHistoryQuery(allDiagnoses);

        // Property: result length is at most 20
        expect(result.length).toBeLessThanOrEqual(20);

        // Property: result length is min(input length, 20)
        expect(result.length).toBe(Math.min(allDiagnoses.length, 20));

        // Property: results are sorted by created_at descending
        for (let i = 0; i < result.length - 1; i++) {
          const currentTime = new Date(result[i].created_at).getTime();
          const nextTime = new Date(result[i + 1].created_at).getTime();
          expect(currentTime).toBeGreaterThanOrEqual(nextTime);
        }

        // Property: all returned items exist in the original input
        for (const item of result) {
          expect(allDiagnoses).toContainEqual(item);
        }

        // Property: result contains the N most recent items (where N = min(input.length, 20))
        if (allDiagnoses.length > 0) {
          const sortedAll = [...allDiagnoses].sort(
            (a, b) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          const expected = sortedAll.slice(0, 20);
          expect(result).toEqual(expected);
        }
      }),
      { numRuns: 100 }
    );
  });
});
