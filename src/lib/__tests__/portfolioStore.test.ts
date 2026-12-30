import { describe, expect, it } from "vitest";
import { removeSampleHoldings } from "@/lib/portfolioStore";
import type { SipHolding } from "@/types/portfolio";

const holding = (id: string, dataSource: SipHolding["dataSource"]): SipHolding => ({
  id,
  schemeName: `${id} Fund`,
  amc: "Example AMC",
  category: "FLEXI_CAP",
  planType: "DIRECT",
  monthlySipAmount: 1000,
  startDate: "2024-01-01",
  investedAmount: 1000,
  currentValue: 1100,
  cashFlows: [{ date: "2024-01-01", amount: -1000 }],
  dataSource,
});

describe("legacy sample holding cleanup", () => {
  it("removes demo holdings but preserves manually entered and imported holdings", () => {
    const manual = holding("manual", "MANUAL_ENTRY");
    const imported = holding("imported", "CSV_IMPORT");

    expect(
      removeSampleHoldings([
        holding("old-demo", "SAMPLE"),
        manual,
        imported,
      ]),
    ).toEqual([manual, imported]);
  });
});
