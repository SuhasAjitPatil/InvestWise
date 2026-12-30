import { describe, expect, it } from "vitest";
import {
  buildMonthlySipPerformance,
  buildSipTransactionPerformance,
} from "@/lib/finance/monthlySipPerformance";
import type { FundNavResponse } from "@/lib/services/mfapi";

const navHistory: FundNavResponse = {
  meta: { scheme_code: 123, scheme_name: "Example Fund" },
  data: [
    { date: "28-02-2021", nav: 12 },
    { date: "01-02-2021", nav: 11 },
    { date: "31-01-2021", nav: 11 },
    { date: "01-01-2021", nav: 10 },
  ],
};

describe("monthly SIP performance", () => {
  it("builds month-end values, cumulative invested amounts, and flow-adjusted returns", () => {
    const result = buildMonthlySipPerformance(
      [
        { date: "2021-01-01", amount: -100 },
        { date: "2021-02-01", amount: -100 },
      ],
      navHistory,
    );

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      month: "2021-01",
      netContribution: 100,
      cumulativeInvested: 100,
      value: 110,
      gain: 10,
    });
    expect(result[0].returnPct).toBeCloseTo(10);
    expect(result[1]).toMatchObject({
      month: "2021-02",
      netContribution: 100,
      cumulativeInvested: 200,
    });
    expect(result[1].value).toBeCloseTo((100 / 10 + 100 / 11) * 12);
    expect(result[1].gain).toBeCloseTo((100 / 11 * 12 - 100) + 10);
    expect(result[1].returnPct).toBeCloseTo(((100 / 11 * 12 - 100) + 10) / 210 * 100);
  });

  it("surfaces missing NAV coverage instead of presenting a fabricated monthly series", () => {
    expect(() =>
      buildMonthlySipPerformance(
        [{ date: "2020-01-01", amount: -100 }],
        navHistory,
      ),
    ).toThrow(/not available near every transaction date/);
  });

  it("reconstructs per-contribution NAV, units, and gain/loss from historical prices", () => {
    const result = buildSipTransactionPerformance(
      [
        { date: "2021-01-01", amount: -100 },
        { date: "2021-02-01", amount: -100 },
      ],
      navHistory,
    );

    expect(result.snapshot).toEqual({
      date: "2021-02-28",
      nav: 12,
      previousNav: 11,
    });
    expect(result.transactions[0]).toMatchObject({
      date: "2021-02-01",
      amount: 100,
      nav: 11,
      daysHeld: 27,
    });
    expect(result.transactions[0].units).toBeCloseTo(100 / 11);
    expect(result.transactions[0].gain).toBeCloseTo(100 / 11 * 12 - 100);
    expect(result.transactions[1].returnPct).toBeCloseTo(20);
  });
});
