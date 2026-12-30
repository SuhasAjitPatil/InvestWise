import type {
  DiagnosticResult,
  NextActionCard,
  OverlapPair,
  SipHolding,
} from "@/types/portfolio";

export function buildTemplateActions(
  holdings: SipHolding[],
  diagnostics: DiagnosticResult[],
  overlapPairs: OverlapPair[],
): NextActionCard[] {
  const actions: NextActionCard[] = [];
  const diagnosticById = new Map(
    diagnostics.map((diagnostic) => [diagnostic.holdingId, diagnostic]),
  );

  for (const holding of holdings) {
    const diagnostic = diagnosticById.get(holding.id);
    if (!diagnostic) continue;
    if (holding.planType === "REGULAR") {
      actions.push({
        id: `switch-direct-${holding.id}`,
        holdingId: holding.id,
        actionType: "REVIEW_PLAN_COST",
        priorityScore: 90,
        headline: `Compare plan costs for ${holding.schemeName}`,
        whyItMatters: `Estimated annual difference is ₹${Math.round(diagnostic.annualExpenseDragInr).toLocaleString("en-IN")} using the supplied expense ratio and a category-level Direct-plan baseline. This is an estimate, not a quoted saving.`,
        estimatedAnnualImpactInr: diagnostic.annualExpenseDragInr,
        stepByStepChecklist: [
          "Check the latest expense ratios for both plan options of the same scheme with the AMC.",
          "Compare the plan features and any distributor services you currently use.",
          "The current simulator models contribution changes only; it does not apply this fee estimate to future values.",
        ],
        taxAndExitLoadNote: "This cost comparison does not account for transaction decisions. Review tax and exit-load consequences independently before making any change.",
      });
    }
    if (
      diagnostic.tenureMonths >= 18 &&
      diagnostic.alphaVsBenchmark !== null &&
      diagnostic.alphaVsBenchmark < -2
    ) {
      actions.push({
        id: `redirect-${holding.id}`,
        holdingId: holding.id,
        actionType: "REVIEW_BENCHMARK_GAP",
        priorityScore: 85,
        headline: `Verify the benchmark comparison for ${holding.schemeName}`,
        whyItMatters: `The supplied comparison shows a ${Math.abs(diagnostic.alphaVsBenchmark).toFixed(1)} percentage-point gap. Check that the benchmark, dates, plan, and return method match before drawing conclusions.`,
        estimatedAnnualImpactInr: 0,
        stepByStepChecklist: [
          "Confirm the benchmark and comparison period from a current, reliable source.",
          "Review the fund's mandate and current disclosures.",
          "Treat this flag as a prompt to investigate, not a prediction or instruction to change your SIP.",
        ],
        taxAndExitLoadNote: "No redemption or SIP change is suggested by this comparison.",
      });
    }
    if (
      diagnostic.tenureMonths >= 18 &&
      holding.planType === "DIRECT" &&
      !holding.sipCloseDate &&
      diagnostic.alphaVsBenchmark !== null &&
      diagnostic.alphaVsBenchmark >= 1.5
    ) {
      actions.push({
        id: `step-up-${holding.id}`,
        holdingId: holding.id,
        actionType: "MODEL_SIP_STEP_UP",
        priorityScore: 55,
        headline: `Explore a 10% annual SIP increase scenario`,
        whyItMatters: `This scenario changes the contribution amount only. Historical comparisons are not forecasts and are not a reason to increase contributions.`,
        estimatedAnnualImpactInr: holding.monthlySipAmount * 12 * 0.1,
        stepByStepChecklist: [
          "Use the simulator to see how a hypothetical annual 10% contribution increase changes the illustration.",
          "Consider affordability and your other financial priorities.",
          "This is a calculator scenario, not a recommendation to change your SIP.",
        ],
        taxAndExitLoadNote: "This contribution-only illustration does not redeem or switch existing units.",
      });
    }
  }

  if (holdings.length >= 4) {
    const handledPairs = new Set<string>();
    for (const pair of overlapPairs.filter((candidate) => candidate.isHighOverlap)) {
      const pairKey = [pair.holdingAId, pair.holdingBId].sort().join("|");
      if (handledPairs.has(pairKey)) continue;
      handledPairs.add(pairKey);
      actions.push({
        id: `overlap-${pairKey.replace("|", "-")}`,
        relatedHoldingIds: [pair.holdingAId, pair.holdingBId],
        actionType: "REVIEW_OVERLAP",
        priorityScore: 60,
        headline: `Review the estimated ${Math.round(pair.overlapPct)}% stock overlap`,
        whyItMatters: `${pair.schemeA} and ${pair.schemeB} share ${pair.sharedStocksCount} of the supplied top holdings.`,
        estimatedAnnualImpactInr: 0,
        stepByStepChecklist: [
          "Review both funds' roles, benchmarks, and complete current holdings.",
          "Consider whether each fund serves a distinct portfolio purpose.",
          "This overlap estimate uses supplied top holdings only; verify current full holdings before drawing conclusions.",
        ],
        taxAndExitLoadNote: "This is an overlap observation, not an instruction to consolidate or redeem. Transactions may have tax or exit-load consequences.",
      });
    }
  }

  if (holdings.length > 8) {
    actions.push({
      id: "rebalance-diversification",
      actionType: "REVIEW_FUND_COUNT",
      priorityScore: 45,
      headline: `Review the ${holdings.length}-fund portfolio`,
      whyItMatters: "More holdings can make allocation, overlap, and rebalancing harder to track.",
      estimatedAnnualImpactInr: 0,
      stepByStepChecklist: [
        "Group each holding by its role in the portfolio.",
        "Check whether holdings have distinct, understandable roles.",
        "Use this count as a review prompt, not a target number of funds.",
      ],
      taxAndExitLoadNote: "No rebalancing or sale is suggested.",
    });
  }
  return actions.sort((a, b) => b.priorityScore - a.priorityScore);
}
