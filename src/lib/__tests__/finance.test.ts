import { describe, expect, it } from "vitest";
import type { CashFlow, SipHolding } from "@/types/portfolio";
import { calculateXirr } from "@/lib/finance/xirr";
import { estimateExpenseDrag } from "@/lib/finance/expenseDrag";
import { calculateTaxAndExit } from "@/lib/finance/taxAndExitGuard";
import { calculateOverlap } from "@/lib/finance/overlapEngine";
import { buildPortfolioDiagnostic } from "@/lib/finance/ruleEngine";
import { matchBenchmarkXirr } from "@/lib/finance/benchmarkMatcher";
import { IsoDateSchema } from "@/types/portfolio";
import { projectPortfolio } from "@/lib/finance/projection";

const baseHolding: SipHolding = {
  id: "fund-a",
  schemeName: "Example Fund Direct Growth",
  amc: "Example AMC",
  category: "FLEXI_CAP",
  planType: "DIRECT",
  monthlySipAmount: 1000,
  startDate: "2020-01-01",
  investedAmount: 1000,
  currentValue: 1200,
  units: 100,
  benchmarkXirr: 10,
  cashFlows: [{ date: "2020-01-01", amount: -1000 }],
};

describe("XIRR", () => {
  it("calculates a one-year annualized return with a terminal value", () => {
    expect(
      calculateXirr(
        [{ date: "2024-01-01", amount: -100 }],
        110,
        "2025-01-01",
      ),
    ).toBeCloseTo(10, 0);
  });

  it("returns null for insufficient tenure or missing signs", () => {
    expect(
      calculateXirr([{ date: "2025-01-01", amount: -100 }], 110, "2025-01-20"),
    ).toBeNull();
    expect(
      calculateXirr([{ date: "2020-01-01", amount: -100 }], 0, "2025-01-01"),
    ).toBeNull();
  });

  it("rejects impossible calendar dates at input boundaries", () => {
    expect(IsoDateSchema.safeParse("2025-02-30").success).toBe(false);
    expect(IsoDateSchema.safeParse("2024-02-29").success).toBe(true);
  });
});

describe("expense drag", () => {
  it("estimates regular-plan spread and does not assign drag to direct plans", () => {
    const regular = estimateExpenseDrag({
      ...baseHolding,
      planType: "REGULAR",
      currentValue: 100_000,
      expenseRatio: 1.35,
    });
    expect(regular.spreadPct).toBeCloseTo(0.9);
    expect(regular.annualExpenseDragInr).toBeCloseTo(900);
    expect(regular.tenYearCompoundedDragInr).toBeGreaterThan(0);
    expect(estimateExpenseDrag(baseHolding).annualExpenseDragInr).toBe(0);
  });
});

describe("tax and exit guard", () => {
  it("weights eligible FIFO tranches and approximates a summary-only investment", () => {
    const flows: CashFlow[] = [
      { date: "2023-01-01", amount: -100 },
      { date: "2025-02-01", amount: -100 },
    ];
    const exact = calculateTaxAndExit(
      { ...baseHolding, exitLoadMonths: 12, cashFlows: flows },
      "2026-01-01",
    );
    expect(exact.ltcgEligibleUnitsPct).toBe(50);
    expect(exact.exitLoadFreeUnitsPct).toBe(50);
    const approximate = calculateTaxAndExit(
      { ...baseHolding, startDate: "2023-01-01", cashFlows: [flows[0]] },
      "2026-01-01",
    );
    expect(approximate.approximated).toBe(true);
    expect(approximate.ltcgEligibleUnitsPct).toBeCloseTo(69.4, 0);
    expect(approximate.exitLoadFreeUnitsPct).toBeNull();
  });
});

describe("overlap and diagnostic rules", () => {
  it("matches by ISIN and detects high overlap", () => {
    const second: SipHolding = {
      ...baseHolding,
      id: "fund-b",
      schemeName: "Another Fund",
      topHoldings: [
        { isin: "IN0001", stockName: "Stock One", weightPct: 30 },
        { isin: "IN0002", stockName: "Stock Two", weightPct: 20 },
      ],
    };
    const first = {
      ...baseHolding,
      topHoldings: [
        { isin: "IN0001", stockName: "Stock One", weightPct: 25 },
        { isin: "IN0002", stockName: "Stock Two", weightPct: 20 },
      ],
    };
    const pair = calculateOverlap([first, second])[0];
    expect(pair.overlapPct).toBe(45);
    expect(pair.isHighOverlap).toBe(true);
  });

  describe("cash-flow-matched benchmark", () => {
    it("replays SIPs at the next available NAV and computes alpha", () => {
      const result = matchBenchmarkXirr(
        {
          ...baseHolding,
          startDate: "2024-01-01",
          cashFlows: [{ date: "2024-01-01", amount: -100 }],
        },
        [
          { date: "2024-01-02", nav: 100 },
          { date: "2025-01-02", nav: 110 },
        ],
        12,
        "2025-01-02",
      );
      expect(result.benchmarkXirr).toBeCloseTo(10, 0);
      expect(result.alpha).toBeCloseTo(2, 0);
    });
  });

  describe("simulation state", () => {
    it("only changes projections for an explicitly selected contribution scenario", () => {
      const holdings = [{
        ...baseHolding,
        id: "simulation-fund",
        benchmarkXirr: 0,
        currentValue: 2000,
      }];
      const summary = buildPortfolioDiagnostic(holdings, "2026-01-01");
      const stepUp = summary.actions.find(
        (action) => action.actionType === "MODEL_SIP_STEP_UP",
      );
      expect(stepUp).toBeDefined();
      const reviewedOnly = summary.actions.map((action) => ({
        ...action,
        completed: action.id === stepUp?.id,
        scenarioSelected: false,
      }));
      const selected = reviewedOnly.map((action) => ({
        ...action,
        scenarioSelected: action.id === stepUp?.id,
      }));

      const reviewedProjection = projectPortfolio(
        holdings,
        summary,
        reviewedOnly,
      );
      const selectedProjection = projectPortfolio(holdings, summary, selected);
      expect(reviewedProjection.at(-1)?.simulated).toBe(
        reviewedProjection.at(-1)?.current,
      );
      expect(selectedProjection.at(-1)!.simulated).toBeGreaterThan(
        selectedProjection.at(-1)!.current,
      );
    });
  });

  it("emits deterministic regular-plan and underperformance actions", () => {
    const holdings = [
      {
        ...baseHolding,
        id: "regular",
        planType: "REGULAR" as const,
        benchmarkXirr: 20,
      },
    ];
    const result = buildPortfolioDiagnostic(holdings, "2026-01-01");
    expect(result.actions.some((action) => action.actionType === "REVIEW_PLAN_COST")).toBe(true);
    expect(result.actions.some((action) => action.actionType === "REVIEW_BENCHMARK_GAP")).toBe(true);
  });
});
