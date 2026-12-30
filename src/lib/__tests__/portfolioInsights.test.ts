import { describe, expect, it } from "vitest";
import { buildPortfolioInsights } from "@/lib/finance/portfolioInsights";
import { buildPortfolioDiagnostic } from "@/lib/finance/ruleEngine";
import type { SipHolding } from "@/types/portfolio";

const holding: SipHolding = {
  id: "holding-1",
  schemeName: "Example Fund",
  amc: "Example AMC",
  category: "FLEXI_CAP",
  planType: "DIRECT",
  monthlySipAmount: 1000,
  startDate: "2024-01-01",
  investedAmount: 10000,
  currentValue: 12000,
  cashFlowBasis: "ACTUAL_TRANSACTIONS",
  cashFlows: [
    { date: "2024-01-01", amount: -10000 },
  ],
};

describe("portfolio overview insights", () => {
  it("shows portfolio-specific observations and rule-based review prompts", () => {
    const holdings = [
      holding,
      {
        ...holding,
        id: "holding-2",
        category: "DEBT" as const,
        planType: "REGULAR" as const,
      },
    ];
    const summary = buildPortfolioDiagnostic(holdings, "2026-01-01");
    const insights = buildPortfolioInsights(holdings, summary);

    expect(insights.looksGood.map((insight) => insight.title)).toContain(
      "Ongoing SIPs are recorded",
    );
    expect(insights.looksGood.map((insight) => insight.title)).toContain(
      "Funds span 2 categories",
    );
    expect(insights.looksGood.map((insight) => insight.title)).toContain(
      "Current value is above recorded contributions",
    );
    expect(insights.worthReviewing.map((insight) => insight.title)).toContain(
      summary.actions[0].headline,
    );
  });

  it("explains when estimated dates limit return confidence", () => {
    const estimatedHolding = {
      ...holding,
      cashFlowBasis: "ESTIMATED_MONTHLY" as const,
    };
    const summary = buildPortfolioDiagnostic([estimatedHolding], "2026-01-01");
    const insights = buildPortfolioInsights([estimatedHolding], summary);

    expect(insights.worthReviewing.map((insight) => insight.title)).toContain(
      "Check estimated transaction dates",
    );
    expect(insights.looksGood.find((insight) =>
      insight.title === "Current value is above recorded contributions",
    )?.detail).toContain("some transaction details may be estimated");
  });

  it("clarifies the limits of an overview when no rules trigger prompts", () => {
    const summary = buildPortfolioDiagnostic([{
      ...holding,
      investedAmount: 0,
      currentValue: 0,
      monthlySipAmount: 0,
      cashFlows: [],
    }], "2026-01-01");
    const insights = buildPortfolioInsights([{
      ...holding,
      investedAmount: 0,
      currentValue: 0,
      monthlySipAmount: 0,
      cashFlows: [],
    }], summary);

    expect(insights.worthReviewing[0].title).toBe(
      "No rule-based prompts were triggered",
    );
    expect(insights.worthReviewing[0].detail).toContain(
      "not a guarantee of portfolio suitability",
    );
  });
});
