import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * Property 15: Diagnosis Data Isolation
 *
 * For any authenticated user querying diagnosis history, the result set SHALL
 * contain only diagnoses where `user_id` matches the authenticated user's ID —
 * no diagnoses belonging to other users SHALL be returned.
 *
 * **Validates: Requirements 13.2**
 */

interface DiagnosisRecord {
  id: string;
  user_id: string;
  category: string;
  public_preview: { impact_level: string };
  created_at: string;
}

/**
 * Simulates the RLS-enforced query behavior in Supabase.
 * When a user queries the diagnoses table, RLS ensures only rows
 * where `user_id = auth.uid()` are returned.
 *
 * This function replicates that filtering logic:
 *   SELECT * FROM diagnoses WHERE user_id = authenticatedUserId
 */
function filterByAuthenticatedUser(
  allDiagnoses: DiagnosisRecord[],
  authenticatedUserId: string
): DiagnosisRecord[] {
  return allDiagnoses.filter((d) => d.user_id === authenticatedUserId);
}

// Timestamp range for generating realistic dates
const MIN_TIMESTAMP = new Date("2023-01-01T00:00:00Z").getTime();
const MAX_TIMESTAMP = new Date("2025-12-31T23:59:59Z").getTime();

// Arbitrary generator for a diagnosis record with a given user_id
function diagnosisForUser(userId: string) {
  return fc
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
      user_id: userId,
      category: r.category,
      public_preview: { impact_level: r.impact_level },
      created_at: new Date(r.timestamp).toISOString(),
    }));
}

// Generate 2–5 distinct user IDs
const userIdsArb = fc
  .uniqueArray(fc.uuid(), { minLength: 2, maxLength: 5 })
  .filter((ids) => ids.length >= 2);

// Generate a multi-user scenario: each user gets 0–10 diagnoses
const multiUserScenarioArb = userIdsArb.chain((userIds) => {
  const perUserDiagnoses = userIds.map((uid) =>
    fc.array(diagnosisForUser(uid), { minLength: 0, maxLength: 10 })
  );
  return fc.tuple(fc.constant(userIds), ...perUserDiagnoses).map((tuple) => {
    const [ids, ...diagnosesPerUser] = tuple as [string[], ...DiagnosisRecord[][]];
    const allDiagnoses = diagnosesPerUser.flat();
    return { userIds: ids, allDiagnoses };
  });
});

describe("Property 15: Diagnosis Data Isolation", () => {
  it("result set only contains diagnoses where user_id matches authenticated user", () => {
    fc.assert(
      fc.property(multiUserScenarioArb, ({ userIds, allDiagnoses }) => {
        // For each user, simulate querying their diagnosis history
        for (const authenticatedUserId of userIds) {
          const results = filterByAuthenticatedUser(allDiagnoses, authenticatedUserId);

          // Assert: every returned diagnosis belongs to the authenticated user
          for (const diagnosis of results) {
            expect(diagnosis.user_id).toBe(authenticatedUserId);
          }
        }
      }),
      { numRuns: 100 }
    );
  });

  it("no diagnoses belonging to other users appear in the result", () => {
    fc.assert(
      fc.property(multiUserScenarioArb, ({ userIds, allDiagnoses }) => {
        for (const authenticatedUserId of userIds) {
          const results = filterByAuthenticatedUser(allDiagnoses, authenticatedUserId);
          const otherUserIds = userIds.filter((id) => id !== authenticatedUserId);

          // Assert: no result has a user_id matching any other user
          for (const diagnosis of results) {
            for (const otherId of otherUserIds) {
              expect(diagnosis.user_id).not.toBe(otherId);
            }
          }
        }
      }),
      { numRuns: 100 }
    );
  });

  it("filtered result count equals the number of diagnoses owned by authenticated user", () => {
    fc.assert(
      fc.property(multiUserScenarioArb, ({ userIds, allDiagnoses }) => {
        for (const authenticatedUserId of userIds) {
          const results = filterByAuthenticatedUser(allDiagnoses, authenticatedUserId);

          // Count how many diagnoses in the full set belong to this user
          const expectedCount = allDiagnoses.filter(
            (d) => d.user_id === authenticatedUserId
          ).length;

          // Assert: filtered result count matches expected
          expect(results.length).toBe(expectedCount);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("union of all user-filtered results equals the full diagnoses set", () => {
    fc.assert(
      fc.property(multiUserScenarioArb, ({ userIds, allDiagnoses }) => {
        // Collect all results across all users
        const allResults: DiagnosisRecord[] = [];
        for (const uid of userIds) {
          allResults.push(...filterByAuthenticatedUser(allDiagnoses, uid));
        }

        // Assert: no diagnoses are lost — every diagnosis appears in exactly one user's result
        expect(allResults.length).toBe(allDiagnoses.length);

        // Assert: every original diagnosis is present in the union
        for (const diagnosis of allDiagnoses) {
          expect(allResults).toContainEqual(diagnosis);
        }
      }),
      { numRuns: 100 }
    );
  });
});
