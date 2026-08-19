import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { calculateCardinality, CardinalityInputs } from "../cardinality";

/**
 * Property 3: Cardinality Formula Correctness
 *
 * For any CardinalityInputs with at least one active label,
 * calculateCardinality SHALL return a totalActiveSeries equal to
 * the number of microservices multiplied by the product of the
 * cardinalities of all active labels.
 *
 * **Validates: Requirements 3.2**
 */

const LABEL_CARDINALITIES = {
  user_id: 100_000,
  order_id: 1_000_000,
  region: 20,
  status_code: 5,
} as const;

/**
 * Arbitrary that generates CardinalityInputs with at least one active label.
 */
const cardinalityInputsWithAtLeastOneLabel: fc.Arbitrary<CardinalityInputs> =
  fc
    .record({
      microservices: fc.integer({ min: 1, max: 100 }),
      baseRPS: fc.integer({ min: 10, max: 100_000 }),
      labels: fc
        .record({
          user_id: fc.boolean(),
          order_id: fc.boolean(),
          region: fc.boolean(),
          status_code: fc.boolean(),
        })
        .filter(
          (labels) =>
            labels.user_id ||
            labels.order_id ||
            labels.region ||
            labels.status_code
        ),
    });

describe("Property 3: Cardinality Formula Correctness", () => {
  it("totalActiveSeries equals microservices × product of active label cardinalities", () => {
    fc.assert(
      fc.property(cardinalityInputsWithAtLeastOneLabel, (inputs) => {
        const result = calculateCardinality(inputs);

        // Compute expected totalActiveSeries
        const activeCardinalities = (
          Object.entries(inputs.labels) as [keyof typeof LABEL_CARDINALITIES, boolean][]
        )
          .filter(([, active]) => active)
          .map(([key]) => LABEL_CARDINALITIES[key]);

        const labelProduct = activeCardinalities.reduce(
          (product, cardinality) => product * cardinality,
          1
        );

        const expectedTotalActiveSeries = inputs.microservices * labelProduct;

        expect(result.totalActiveSeries).toBe(expectedTotalActiveSeries);
      }),
      { numRuns: 100 }
    );
  });
});


/**
 * Property 4: Cardinality Derived Metrics Are Monotonically Increasing
 *
 * For any two CardinalityInputs where one produces a higher totalActiveSeries
 * than the other, the higher series count SHALL also produce higher ramUsageMB
 * and higher estimatedMonthlyCostUSD.
 *
 * **Validates: Requirements 3.3, 3.4**
 */

/**
 * Arbitrary that generates a pair of CardinalityInputs where
 * the second produces a strictly higher totalActiveSeries than the first.
 * We achieve this by generating a "low" input with fewer microservices/labels
 * and a "high" input with more microservices/labels, ensuring distinct series counts.
 */
const cardinalityInputPairWithDifferentSeries: fc.Arbitrary<
  [CardinalityInputs, CardinalityInputs]
> = fc
  .record({
    microservicesLow: fc.integer({ min: 1, max: 50 }),
    microservicesHigh: fc.integer({ min: 51, max: 100 }),
    baseRPS: fc.integer({ min: 10, max: 100_000 }),
    labelsLow: fc.record({
      user_id: fc.boolean(),
      order_id: fc.boolean(),
      region: fc.boolean(),
      status_code: fc.boolean(),
    }),
    labelsHigh: fc.record({
      user_id: fc.boolean(),
      order_id: fc.boolean(),
      region: fc.boolean(),
      status_code: fc.boolean(),
    }),
  })
  .map(({ microservicesLow, microservicesHigh, baseRPS, labelsLow, labelsHigh }) => {
    const inputA: CardinalityInputs = {
      microservices: microservicesLow,
      baseRPS,
      labels: labelsLow,
    };
    const inputB: CardinalityInputs = {
      microservices: microservicesHigh,
      baseRPS,
      labels: labelsHigh,
    };
    return [inputA, inputB] as [CardinalityInputs, CardinalityInputs];
  })
  .filter(([inputA, inputB]) => {
    // Only keep pairs where series counts differ
    const resultA = calculateCardinality(inputA);
    const resultB = calculateCardinality(inputB);
    return resultA.totalActiveSeries !== resultB.totalActiveSeries;
  })
  .map(([inputA, inputB]) => {
    // Ensure the first element always has lower totalActiveSeries
    const resultA = calculateCardinality(inputA);
    const resultB = calculateCardinality(inputB);
    if (resultA.totalActiveSeries < resultB.totalActiveSeries) {
      return [inputA, inputB] as [CardinalityInputs, CardinalityInputs];
    }
    return [inputB, inputA] as [CardinalityInputs, CardinalityInputs];
  });

describe("Property 4: Cardinality Derived Metrics Are Monotonically Increasing", () => {
  it("higher totalActiveSeries always produces higher or equal ramUsageMB and estimatedMonthlyCostUSD", () => {
    fc.assert(
      fc.property(cardinalityInputPairWithDifferentSeries, ([inputLow, inputHigh]) => {
        const resultLow = calculateCardinality(inputLow);
        const resultHigh = calculateCardinality(inputHigh);

        // Confirm ordering of totalActiveSeries
        expect(resultHigh.totalActiveSeries).toBeGreaterThan(resultLow.totalActiveSeries);

        // Monotonicity: higher series => higher or equal RAM (>= due to rounding at 2 decimal places)
        expect(resultHigh.ramUsageMB).toBeGreaterThanOrEqual(resultLow.ramUsageMB);

        // Monotonicity: higher series => higher or equal cost (>= due to rounding at 2 decimal places)
        expect(resultHigh.estimatedMonthlyCostUSD).toBeGreaterThanOrEqual(
          resultLow.estimatedMonthlyCostUSD
        );
      }),
      { numRuns: 100 }
    );
  });
});
