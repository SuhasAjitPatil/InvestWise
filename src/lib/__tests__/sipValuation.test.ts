import { describe, expect, it } from "vitest";
import { estimateSipValuation } from "@/lib/finance/sipValuation";
import type { FundNavResponse } from "@/lib/services/mfapi";

const navHistory: FundNavResponse = {
  meta: { scheme_code: 123, scheme_name: "Example Fund" },
  data: [
    { date: "02-03-2021", nav: 125 },
    { date: "01-02-2021", nav: 110 },
    { date: "02-01-2021", nav: 100 },
  ],
};

describe("manual SIP valuation", () => {
  it("estimates contributions, units, and current value through a closed SIP month", () => {
    const result = estimateSipValuation(
      {
        monthlySipAmount: 100,
        startDate: "2021-01-01",
        sipCloseDate: "2021-02-28",
      },
      navHistory,
      "2021-03-15",
    );

    expect(result.investedAmount).toBe(200);
    expect(result.cashFlows).toEqual([
      { date: "2021-01-02", amount: -100 },
      { date: "2021-02-01", amount: -100 },
    ]);
    expect(result.units).toBeCloseTo(100 / 100 + 100 / 110);
    expect(result.currentValue).toBeCloseTo(result.units * 125);
    expect(result.valuationAsOfDate).toBe("2021-03-02");
  });

  it("rejects an installment date too far from the available NAV history", () => {
    expect(() =>
      estimateSipValuation(
        {
          monthlySipAmount: 100,
          startDate: "2019-01-01",
        },
        navHistory,
        "2021-03-15",
      ),
    ).toThrow(/not available near every SIP installment date/);
  });
});
