/**
 * Cardinality and Cost Explosion Simulator
 *
 * Calculates total active metric series, RAM usage, and estimated cloud costs
 * based on microservice count, request rate, and enabled high-cardinality labels.
 */

export interface CardinalityInputs {
  microservices: number; // 1-100
  baseRPS: number; // 10-100,000
  labels: {
    user_id: boolean; // cardinality: ~100,000
    order_id: boolean; // cardinality: ~1,000,000
    region: boolean; // cardinality: ~20
    status_code: boolean; // cardinality: ~5
  };
}

export interface CardinalityResult {
  totalActiveSeries: number;
  ramUsageMB: number;
  estimatedMonthlyCostUSD: number;
  chartData: Array<{ series: number; ram: number; cost: number }>;
}

/** Known cardinality values for each dynamic label */
const LABEL_CARDINALITIES: Record<keyof CardinalityInputs["labels"], number> = {
  user_id: 100_000,
  order_id: 1_000_000,
  region: 20,
  status_code: 5,
};

/** Approximate bytes per active series in Prometheus TSDB memory */
const BYTES_PER_SERIES = 2048; // ~2KB

/** Base rate for exponential cost model ($/month per 1000 series at exponent 1.0) */
const BASE_RATE_USD = 0.1;

/** Cost exponent — models super-linear cloud pricing at scale */
const COST_EXPONENT = 1.2;

/**
 * Compute RAM usage in MB for a given number of active series.
 */
function computeRamMB(seriesCount: number): number {
  return (seriesCount * BYTES_PER_SERIES) / (1024 * 1024);
}

/**
 * Compute estimated monthly cost using exponential pricing model.
 * Formula: baseRate × (series / 1000) ^ 1.2
 */
function computeMonthlyCostUSD(seriesCount: number): number {
  if (seriesCount <= 0) return 0;
  return BASE_RATE_USD * Math.pow(seriesCount / 1000, COST_EXPONENT);
}

/**
 * Generate chart data points from 0 up to totalActiveSeries.
 * Produces 10 evenly-spaced data points for Recharts visualization.
 */
function generateChartData(
  totalActiveSeries: number
): Array<{ series: number; ram: number; cost: number }> {
  const NUM_POINTS = 10;
  const points: Array<{ series: number; ram: number; cost: number }> = [];

  if (totalActiveSeries <= 0) {
    points.push({ series: 0, ram: 0, cost: 0 });
    return points;
  }

  for (let i = 0; i <= NUM_POINTS; i++) {
    const series = Math.round((totalActiveSeries / NUM_POINTS) * i);
    points.push({
      series,
      ram: Math.round(computeRamMB(series) * 100) / 100,
      cost: Math.round(computeMonthlyCostUSD(series) * 100) / 100,
    });
  }

  return points;
}

/**
 * Calculate cardinality metrics based on user inputs.
 *
 * Algorithm:
 * 1. Gather cardinality values for all enabled labels
 * 2. Total active series = microservices × product(active label cardinalities)
 *    - If no labels active, baseline is 1 series per microservice
 * 3. RAM = totalActiveSeries × 2KB, converted to MB
 * 4. Cost = baseRate × (totalActiveSeries / 1000) ^ 1.2
 * 5. Generate 10 chart data points from 0 to totalActiveSeries
 */
export function calculateCardinality(
  inputs: CardinalityInputs
): CardinalityResult {
  const { microservices, labels } = inputs;

  // Edge case: 0 or negative microservices
  if (microservices <= 0) {
    return {
      totalActiveSeries: 0,
      ramUsageMB: 0,
      estimatedMonthlyCostUSD: 0,
      chartData: [{ series: 0, ram: 0, cost: 0 }],
    };
  }

  // Gather cardinalities for enabled labels
  const activeCardinalities = (
    Object.entries(labels) as [keyof CardinalityInputs["labels"], boolean][]
  )
    .filter(([, active]) => active)
    .map(([key]) => LABEL_CARDINALITIES[key]);

  // Compute total active series
  let totalActiveSeries: number;
  if (activeCardinalities.length === 0) {
    // Baseline: 1 series per microservice when no labels are active
    totalActiveSeries = microservices;
  } else {
    // Product of all active label cardinalities × microservices
    const labelProduct = activeCardinalities.reduce(
      (product, cardinality) => product * cardinality,
      1
    );
    totalActiveSeries = microservices * labelProduct;
  }

  const ramUsageMB = computeRamMB(totalActiveSeries);
  const estimatedMonthlyCostUSD = computeMonthlyCostUSD(totalActiveSeries);
  const chartData = generateChartData(totalActiveSeries);

  return {
    totalActiveSeries,
    ramUsageMB: Math.round(ramUsageMB * 100) / 100,
    estimatedMonthlyCostUSD: Math.round(estimatedMonthlyCostUSD * 100) / 100,
    chartData,
  };
}
