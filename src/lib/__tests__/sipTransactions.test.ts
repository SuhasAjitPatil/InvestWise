import { describe, expect, it } from "vitest";
import { addLumpSumToHolding } from "@/lib/finance/sipTransactions";
import type { FundNavResponse } from "@/lib/services/mfapi";
import type { SipHolding } from "@/types/portfolio";

const navHistory: FundNavResponse = {
  meta: { scheme_code: 123, scheme_name: "Example Fund" },
  data: [
    { date: "02-03-2021", nav: 125 },
    { date: "01-02-2021", nav: 110 },
    { date: "02-01-2021", nav: 100 },
  ],
};

const holding: SipHolding = {
  id: "holding-1",
  schemeCode: "123",
  schemeName: "Example Fund",
  amc: "Example AMC",
  category: "FLEXI_CAP",
  planType: "DIRECT",
  monthlySipAmount: 1000,
  startDate: "2021-01-01",
  investedAmount: 1000,
  currentValue: 1250,
  units: 10,
  cashFlowBasis: "ESTIMATED_MONTHLY",
  cashFlows: [
    {
      date: "2021-01-01",
      amount: -1000,
      navDate: "2021-01-02",
      nav: 100,
      units: 10,
    },
  ],
};

describe("adding a lump-sum investment to a SIP holding", () => {
  it("adds a dated transaction and updates units and values using historical NAV", () => {
    const updated = addLumpSumToHolding(
      holding,
      { date: "2021-02-01", amount: 220 },
      navHistory,
      "2021-03-15",
    );

    expect(updated.investedAmount).toBe(1220);
    expect(updated.units).toBeCloseTo(12);
    expect(updated.currentValue).toBeCloseTo(1500);
    expect(updated.valuationAsOfDate).toBe("2021-03-02");
    expect(updated.cashFlows.at(-1)).toMatchObject({
      date: "2021-02-01",
      amount: -220,
      kind: "LUMP_SUM",
      navDate: "2021-02-01",
      nav: 110,
      units: 2,
    });
    expect(updated.cashFlowBasis).toBe("ESTIMATED_MONTHLY");
  });

  it("rejects future dates and dates without nearby NAV", () => {
    expect(() =>
      addLumpSumToHolding(
        holding,
        { date: "2021-03-16", amount: 100 },
        navHistory,
        "2021-03-15",
      ),
    ).toThrow(/cannot be in the future/);

    expect(() =>
      addLumpSumToHolding(
        holding,
        { date: "2020-01-01", amount: 100 },
        navHistory,
        "2021-03-15",
      ),
    ).toThrow(/not available near this investment date/);
  });
});
