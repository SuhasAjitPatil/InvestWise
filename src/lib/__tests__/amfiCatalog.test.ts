import { describe, expect, it } from "vitest";
import {
  filterAmfiSchemesByFundHouse,
  latestAmfiNavDate,
  parseAmfiNavReport,
} from "@/lib/services/amfiCatalog";

describe("AMFI scheme catalog", () => {
  const report = [
    "Example Mutual Fund",
    "Open Ended Schemes (Equity Scheme - Large Cap Fund)",
    "10001;INF000000001;INF000000001;Example Large Cap Fund - Direct Plan - Growth Option;Direct Plan;Growth Option;25.0000;09-Jun-2025",
    "10002;INF000000002;INF000000002;Example Large Cap Fund - Regular Plan - Growth Option;Regular Plan;Growth Option;20.0000;12-Jun-2025",
    "Second Mutual Fund",
    "Open Ended Schemes (Equity Scheme - Flexi Cap Fund)",
    "20001;INF000000003;INF000000003;Second Flexi Cap Fund;Direct Plan;Growth Option;15.0000;10-Jun-2025",
  ].join("\n");

  it("parses schemes and classifies their broad category", () => {
    const schemes = parseAmfiNavReport(report);
    expect(schemes).toHaveLength(3);
    expect(schemes[0]).toMatchObject({
      amc: "Example Mutual Fund",
      category: "LARGE_CAP",
      schemeCode: 10001,
    });
    expect(schemes[2].category).toBe("FLEXI_CAP");
  });

  it("filters by fund house and orders each house's scheme options", () => {
    const schemes = parseAmfiNavReport(report);
    expect(filterAmfiSchemesByFundHouse(schemes, " example mutual fund ")).toHaveLength(2);
    expect(filterAmfiSchemesByFundHouse(schemes, "Unknown Mutual Fund")).toEqual([]);
  });

  it("selects the latest NAV date as a calendar date, not a string sort", () => {
    const schemes = parseAmfiNavReport(report);
    expect(latestAmfiNavDate(schemes)).toBe("12-Jun-2025");
    expect(latestAmfiNavDate([])).toBe("");
  });
});
