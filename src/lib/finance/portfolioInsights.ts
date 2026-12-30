import type { PortfolioDiagnosticSummary, SipHolding } from "@/types/portfolio";

export interface PortfolioInsight {
  title: string;
  detail: string;
}

export function buildPortfolioInsights(
  holdings: SipHolding[],
  summary: PortfolioDiagnosticSummary,
): { looksGood: PortfolioInsight[]; worthReviewing: PortfolioInsight[] } {
  const looksGood: PortfolioInsight[] = [];
  const worthReviewing: PortfolioInsight[] = [];
  const activeSips = holdings.filter(
    (holding) => !holding.sipCloseDate && holding.monthlySipAmount > 0,
  ).length;
  const categoryCount = new Set(holdings.map((holding) => holding.category)).size;
  const estimatedCashFlows = holdings.some(
    (holding) => holding.cashFlowBasis === "ESTIMATED_MONTHLY",
  );

  if (activeSips > 0) {
    looksGood.push({
      title: "Ongoing SIPs are recorded",
      detail: `${activeSips} open SIP${activeSips === 1 ? "" : "s"} with a combined monthly amount of ${formatInr(summary.totalMonthlySip)}.`,
    });
  }
  if (categoryCount > 1) {
    looksGood.push({
      title: `Funds span ${categoryCount} categories`,
      detail:
        "This gives you a useful view of category mix. Category labels alone do not establish portfolio diversification.",
    });
  }
  if (
    summary.totalInvested > 0 &&
    summary.totalCurrentValue > summary.totalInvested
  ) {
    const difference = summary.totalCurrentValue - summary.totalInvested;
    looksGood.push({
      title: "Current value is above recorded contributions",
      detail: `${formatInr(difference)} above the recorded invested amount in this snapshot. This is not an annualized return${estimatedCashFlows ? ", and some transaction details may be estimated." : "."}`,
    });
  }
  if (looksGood.length === 0) {
    looksGood.push({
      title: "Your portfolio is ready to review",
      detail: `${holdings.length} holding${holdings.length === 1 ? " is" : "s are"} being tracked. Add any remaining investments for a more complete portfolio view.`,
    });
  }

  const openActions = summary.actions.filter((action) => !action.completed);
  worthReviewing.push(
    ...openActions.slice(0, 2).map((action) => ({
      title: action.headline,
      detail: action.whyItMatters,
    })),
  );
  if (estimatedCashFlows && worthReviewing.length < 3) {
    worthReviewing.push({
      title: "Check estimated transaction dates",
      detail:
        "At least one holding uses estimated SIP dates. Actual dates from your transaction history can make return and holding-period figures more reliable.",
    });
  }
  if (worthReviewing.length === 0) {
    worthReviewing.push({
      title: openActions.length === 0 && summary.actions.length > 0
        ? "Your review prompts are marked reviewed"
        : "No rule-based prompts were triggered",
      detail:
        "These checks use the information currently available in InvestWise. No prompts is not a guarantee of portfolio suitability.",
    });
  }

  return { looksGood, worthReviewing };
}

function formatInr(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}
