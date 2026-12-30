import type {
  DiagnosticFlag,
  DiagnosticResult,
  NextActionCard,
  OverlapPair,
  PortfolioDiagnosticSummary,
  SipHolding,
} from "@/types/portfolio";
import { buildTemplateActions } from "@/lib/actions/templateActions";
import { calculateOverlap } from "./overlapEngine";
import { calculateTaxAndExit } from "./taxAndExitGuard";
import { estimateExpenseDrag } from "./expenseDrag";
import { calculateXirr } from "./xirr";
import { monthsBetween, todayIso } from "./dates";

function flagsForHolding(
  holding: SipHolding,
  result: Omit<DiagnosticResult, "flags">,
  overlapPairs: OverlapPair[],
  fundCount: number,
): DiagnosticFlag[] {
  const flags: DiagnosticFlag[] = [];
  if (holding.planType === "REGULAR") {
    flags.push({
      code: "REGULAR_PLAN_DRAG",
      severity: "HIGH",
      metrics: { annualDragInr: result.annualExpenseDragInr },
    });
  }
  if (
    result.tenureMonths >= 18 &&
    result.alphaVsBenchmark !== null &&
    result.alphaVsBenchmark < -2
  ) {
    flags.push({
      code: "PERSISTENT_UNDERPERFORMER",
      severity: "HIGH",
      metrics: { alphaPct: result.alphaVsBenchmark },
    });
  }
  const highPairs = overlapPairs.filter(
    (pair) =>
      pair.isHighOverlap &&
      (pair.holdingAId === holding.id || pair.holdingBId === holding.id),
  );
  if (highPairs.length > 0 && fundCount >= 4) {
    flags.push({
      code: "HIGH_CATEGORY_OVERLAP",
      severity: "MEDIUM",
      metrics: {
        maxOverlapPct: Math.max(...highPairs.map((pair) => pair.overlapPct)),
      },
    });
  }
  if (
    result.tenureMonths >= 18 &&
    holding.planType === "DIRECT" &&
    result.alphaVsBenchmark !== null &&
    result.alphaVsBenchmark >= 1.5
  ) {
    flags.push({
      code: "STRONG_OUTPERFORMER",
      severity: "OPPORTUNITY",
      metrics: { alphaPct: result.alphaVsBenchmark },
    });
  }
  if (fundCount > 8) {
    flags.push({
      code: "OVER_DIVERSIFIED_PORTFOLIO",
      severity: "MEDIUM",
      metrics: { fundCount },
    });
  }
  return flags;
}

export function buildPortfolioDiagnostic(
  holdings: SipHolding[],
  asOfDate = todayIso(),
  completedActions: string[] = [],
  selectedScenarios: string[] = [],
): PortfolioDiagnosticSummary {
  const overlapPairs = calculateOverlap(holdings);
  const results: DiagnosticResult[] = holdings.map((holding) => {
    const computedXirr = calculateXirr(
      holding.cashFlows,
      holding.currentValue,
      asOfDate,
    );
    const tenureMonths = monthsBetween(holding.startDate, asOfDate);
    const alphaVsBenchmark =
      computedXirr !== null && holding.benchmarkXirr !== undefined && holding.benchmarkXirr !== null
        ? computedXirr - holding.benchmarkXirr
        : null;
    const drag = estimateExpenseDrag(holding);
    const taxExit = calculateTaxAndExit(holding, asOfDate);
    const base = {
      holdingId: holding.id,
      schemeName: holding.schemeName,
      computedXirr,
      tenureMonths,
      alphaVsBenchmark,
      annualExpenseDragInr: drag.annualExpenseDragInr,
      tenYearCompoundedDragInr: drag.tenYearCompoundedDragInr,
      exitLoadFreeUnitsPct: taxExit.exitLoadFreeUnitsPct,
      ltcgEligibleUnitsPct: taxExit.ltcgEligibleUnitsPct,
      earliestPenaltyFreeDate: taxExit.earliestPenaltyFreeDate,
    };
    return {
      ...base,
      flags: flagsForHolding(holding, base, overlapPairs, holdings.length),
    };
  });

  const actions = buildTemplateActions(holdings, results, overlapPairs).map((action) => ({
    ...action,
    completed: completedActions.includes(action.id),
    scenarioSelected: selectedScenarios.includes(action.id),
  }));
  const totalInvested = holdings.reduce((sum, holding) => sum + holding.investedAmount, 0);
  const totalCurrentValue = holdings.reduce((sum, holding) => sum + holding.currentValue, 0);
  const portfolioFlows = holdings.flatMap((holding) => holding.cashFlows);
  const portfolioXirr = calculateXirr(portfolioFlows, totalCurrentValue, asOfDate);
  const benchmarkWeights = holdings.filter(
    (holding) => holding.benchmarkXirr !== undefined && holding.benchmarkXirr !== null,
  );
  const blendedBenchmarkXirr =
    benchmarkWeights.length === 0
      ? null
      : benchmarkWeights.reduce(
          (sum, holding) =>
            sum + (holding.benchmarkXirr ?? 0) * holding.currentValue,
          0,
        ) /
        benchmarkWeights.reduce((sum, holding) => sum + holding.currentValue, 0);

  return {
    totalInvested,
    totalCurrentValue,
    totalMonthlySip: holdings.reduce(
      (sum, holding) =>
        sum + (holding.sipCloseDate ? 0 : holding.monthlySipAmount),
      0,
    ),
    portfolioXirr,
    blendedBenchmarkXirr,
    estimatedAnnualFeeDragInr: results.reduce(
      (sum, result) => sum + result.annualExpenseDragInr,
      0,
    ),
    estimatedTenYearDragInr: results.reduce(
      (sum, result) => sum + result.tenYearCompoundedDragInr,
      0,
    ),
    fundCount: holdings.length,
    regularPlanCount: holdings.filter((holding) => holding.planType === "REGULAR").length,
    holdings: results,
    overlapPairs,
    actions,
  };
}

export function listActiveFlags(summary: PortfolioDiagnosticSummary): number {
  return summary.holdings.reduce((sum, holding) => sum + holding.flags.length, 0);
}

export function actionForHolding(
  holdingId: string,
  actions: NextActionCard[],
): NextActionCard | undefined {
  return actions.find(
    (action) =>
      action.holdingId === holdingId ||
      action.relatedHoldingIds?.includes(holdingId),
  );
}
