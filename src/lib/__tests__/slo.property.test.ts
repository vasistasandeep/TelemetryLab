import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { calculateSLO, SLOInputs } from "../slo";

/**
 * Property 5: SLO Allowable Downtime Calculation
 *
 * For any valid SLOInputs (sloTarget between 99.0 and 99.99,
 * rollingWindowDays in {7, 30, 90}), calculateSLO SHALL return
 * allowableDowntimeMinutes equal to
 * (rollingWindowDays * 24 * 60) * ((100 - sloTarget) / 100).
 *
 * **Validates: Requirements 5.2**
 */
describe("Property 5: SLO Allowable Downtime Calculation", () => {
  // Generator for valid SLOInputs
  const sloInputsArb: fc.Arbitrary<SLOInputs> = fc.record({
    sloTarget: fc.double({ min: 99.0, max: 99.99, noNaN: true }),
    rollingWindowDays: fc.constantFrom(7 as const, 30 as const, 90 as const),
  });

  it("allowableDowntimeMinutes equals (rollingWindowDays * 24 * 60) * ((100 - sloTarget) / 100)", () => {
    fc.assert(
      fc.property(sloInputsArb, (inputs) => {
        const result = calculateSLO(inputs);

        const totalMinutes = inputs.rollingWindowDays * 24 * 60;
        const expectedDowntime = totalMinutes * ((100 - inputs.sloTarget) / 100);

        // Use relative tolerance for floating point comparison
        expect(result.allowableDowntimeMinutes).toBeCloseTo(expectedDowntime, 10);
      }),
      { numRuns: 100 }
    );
  });
});
