import { describe, expect, it } from "vitest";
import { buildManualHolding } from "@/lib/manualHolding";
import { projectPortfolio } from "@/lib/finance/projection";
import { buildPortfolioDiagnostic } from "@/lib/finance/ruleEngine";
import { estimateExpenseDrag } from "@/lib/finance/expenseDrag";
import { ManualHoldingSchema, type SipHolding } from "@/types/portfolio";

const existingHolding: SipHolding = {
  id: "holding-1",
  schemeCode: "123",
  schemeName: "Example Fund - Direct Growth",
  amc: "Example Mutual Fund",
  category: "FLEXI_CAP",
  planType: "DIRECT",
  monthlySipAmount: 5000,
  startDate: "2021-01-01",
  investedAmount: 2000,
  currentValue: 2500,
  units: 25,
  expenseRatio: 1.2,
  benchmarkName: "Example Index",
  benchmarkXirr: 10,
  exitLoadMonths: 12,
  exitLoadPercent: 1,
  cashFlowBasis: "ACTUAL_TRANSACTIONS",
  cashFlows: [
    { date: "2021-01-03", amount: -1000 },
    { date: "2021-03-08", amount: -1000 },
  ],
};

function formInput(overrides: Record<string, unknown> = {}) {
  return ManualHoldingSchema.parse({
    amc: existingHolding.amc,
    schemeName: existingHolding.schemeName,
    schemeCode: existingHolding.schemeCode,
    category: existingHolding.category,
    planType: existingHolding.planType,
    monthlySipAmount: 5000,
    startDate: existingHolding.startDate,
    investedAmount: 2000,
    currentValue: 2500,
    ...overrides,
  });
}

describe("manual SIP holding creation and editing", () => {
  it("preserves ID and actual dated transactions when the scheme is unchanged", () => {
    const updated = buildManualHolding(
      formInput({ monthlySipAmount: 7000 }),
      existingHolding,
      "2022-05-01",
    );
    expect(updated.id).toBe(existingHolding.id);
    expect(updated.cashFlowBasis).toBe("ACTUAL_TRANSACTIONS");
    expect(updated.cashFlows).toEqual(existingHolding.cashFlows);
    expect(updated.monthlySipAmount).toBe(7000);
    expect(updated.expenseRatio).toBe(existingHolding.expenseRatio);
    expect(updated.exitLoadMonths).toBe(existingHolding.exitLoadMonths);
  });

  it("preserves manual lump-sum transactions when recalculating estimated SIP flows", () => {
    const withLumpSum: SipHolding = {
      ...existingHolding,
      cashFlowBasis: "ESTIMATED_MONTHLY",
      investedAmount: 2500,
      cashFlows: [
        { date: "2021-01-01", amount: -1000 },
        { date: "2021-02-01", amount: -1000 },
        {
          date: "2021-03-08",
          amount: -500,
          kind: "LUMP_SUM",
          navDate: "2021-03-08",
          nav: 100,
          units: 5,
        },
      ],
    };
    const updated = buildManualHolding(
      formInput({ monthlySipAmount: 7000, investedAmount: 2500 }),
      withLumpSum,
      "2022-05-01",
    );
    const lumpSums = updated.cashFlows.filter((flow) => flow.kind === "LUMP_SUM");

    expect(lumpSums).toHaveLength(1);
    expect(lumpSums[0]).toMatchObject({
      date: "2021-03-08",
      amount: -500,
      nav: 100,
      units: 5,
    });
    expect(
      updated.cashFlows.reduce((total, flow) => total - flow.amount, 0),
    ).toBeCloseTo(updated.investedAmount);
  });

  it("re-estimates cash flows when changing the scheme instead of reusing its history", () => {
    const updated = buildManualHolding(
      formInput({
        schemeCode: "456",
        schemeName: "Different Fund - Direct Growth",
      }),
      existingHolding,
      "2021-05-01",
    );
    expect(updated.id).toBe(existingHolding.id);
    expect(updated.cashFlowBasis).toBe("ESTIMATED_MONTHLY");
    expect(updated.cashFlows).toHaveLength(5);
    expect(updated.cashFlows[0].amount).toBe(-400);
    expect(updated.units).toBeUndefined();
    expect(updated.expenseRatio).toBeUndefined();
    expect(updated.benchmarkName).toBeUndefined();
    expect(updated.exitLoadMonths).toBeUndefined();
    expect(updated.exitLoadPercent).toBeUndefined();
  });

  it("allows optional portfolio values to be added later", () => {
    const input = formInput({
      investedAmount: undefined,
      currentValue: undefined,
    });
    const created = buildManualHolding(input, undefined, "2022-05-01");
    expect(created.investedAmount).toBe(0);
    expect(created.currentValue).toBe(0);
    expect(created.cashFlows).toEqual([]);
    expect(created.cashFlowBasis).toBe("ESTIMATED_MONTHLY");
    expect(created.exitLoadMonths).toBeUndefined();
    expect(created.exitLoadPercent).toBeUndefined();
    expect(created.units).toBeUndefined();
  });

  it("limits estimated transactions and future projections for a closed SIP", () => {
    const closed = buildManualHolding(
      formInput({ sipCloseDate: "2021-03-15" }),
      undefined,
      "2021-05-01",
    );
    expect(closed.sipCloseDate).toBe("2021-03-15");
    expect(closed.cashFlows.map((flow) => flow.date)).toEqual([
      "2021-01-01",
      "2021-02-01",
      "2021-03-01",
    ]);

    const diagnosticHolding = {
      ...closed,
      benchmarkXirr: -100,
    };
    const summary = buildPortfolioDiagnostic(
      [diagnosticHolding],
      "2026-01-01",
    );
    expect(summary.totalMonthlySip).toBe(0);
    expect(
      summary.actions.some((action) => action.actionType === "MODEL_SIP_STEP_UP"),
    ).toBe(false);
    const closedFeeDrag = estimateExpenseDrag({
      ...diagnosticHolding,
      planType: "REGULAR",
      expenseRatio: 1.35,
    }).tenYearCompoundedDragInr;
    const noFutureSipFeeDrag = estimateExpenseDrag({
      ...diagnosticHolding,
      planType: "REGULAR",
      expenseRatio: 1.35,
      monthlySipAmount: 0,
    }).tenYearCompoundedDragInr;
    expect(closedFeeDrag).toBe(noFutureSipFeeDrag);

    const closedProjection = projectPortfolio(
      [diagnosticHolding],
      summary,
      [],
      false,
    );
    const openHolding = { ...diagnosticHolding, sipCloseDate: undefined };
    const openSummary = buildPortfolioDiagnostic([openHolding], "2026-01-01");
    const openProjection = projectPortfolio([openHolding], openSummary, [], false);
    expect(closedProjection.at(-1)?.current).toBeLessThan(
      openProjection.at(-1)!.current,
    );
  });

  it("rejects a close date before the SIP start or in the future", () => {
    expect(
      ManualHoldingSchema.safeParse(
        { ...formInput(), sipCloseDate: "2020-12-31" },
      ).success,
    ).toBe(false);
    expect(
      ManualHoldingSchema.safeParse(
        { ...formInput(), sipCloseDate: "2999-01-01" },
      ).success,
    ).toBe(false);
  });
});
