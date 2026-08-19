export interface SLOInputs {
  sloTarget: number; // 99.0 to 99.99 (percentage)
  rollingWindowDays: 7 | 30 | 90;
}

export interface SLOResult {
  errorBudgetPercent: number;
  allowableDowntimeMinutes: number;
  burnRateThresholds: {
    shortWindow: { hours: 1; burnRate: number }; // 14.4x
    longWindow: { hours: 6; burnRate: number }; // 2x
  };
  chartData: Array<{ hour: number; budgetRemaining: number; threshold: number }>;
}

/**
 * Generates burn rate chart data showing error budget depletion over time
 * at different burn rates over the rolling window period.
 *
 * Each data point represents an hour in the rolling window. The budgetRemaining
 * field shows remaining budget (%) at a 1x burn rate (normal consumption).
 * The threshold field shows the budget depletion at the short-window burn rate (14.4x)
 * for alerting reference.
 */
function generateBurnRateChart(
  rollingWindowDays: number
): Array<{ hour: number; budgetRemaining: number; threshold: number }> {
  const totalHours = rollingWindowDays * 24;
  const chartData: Array<{
    hour: number;
    budgetRemaining: number;
    threshold: number;
  }> = [];

  for (let hour = 0; hour <= totalHours; hour++) {
    // Budget remaining at 1x burn rate (normal depletion over the full window)
    const budgetAt1x = Math.max(0, 100 - (hour / totalHours) * 100);

    // Budget remaining at 14.4x burn rate (fast burn - short window alert)
    const budgetAt14_4x = Math.max(0, 100 - (hour / totalHours) * 100 * 14.4);

    chartData.push({
      hour,
      budgetRemaining: Math.round(budgetAt1x * 100) / 100,
      threshold: Math.round(budgetAt14_4x * 100) / 100,
    });
  }

  return chartData;
}

/**
 * Calculates SLO error budget, allowable downtime, burn rate thresholds,
 * and chart data for visualizing budget depletion over time.
 */
export function calculateSLO(inputs: SLOInputs): SLOResult {
  const errorBudgetPercent = 100 - inputs.sloTarget;
  const totalMinutes = inputs.rollingWindowDays * 24 * 60;
  const allowableDowntimeMinutes = totalMinutes * (errorBudgetPercent / 100);

  const burnRateThresholds: SLOResult["burnRateThresholds"] = {
    shortWindow: { hours: 1 as const, burnRate: 14.4 },
    longWindow: { hours: 6 as const, burnRate: 2.0 },
  };

  const chartData = generateBurnRateChart(inputs.rollingWindowDays);

  return {
    errorBudgetPercent,
    allowableDowntimeMinutes,
    burnRateThresholds,
    chartData,
  };
}
