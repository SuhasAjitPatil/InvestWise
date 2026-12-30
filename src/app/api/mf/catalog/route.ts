import { NextResponse } from "next/server";
import {
  filterAmfiSchemesByFundHouse,
  latestAmfiNavDate,
  parseAmfiNavReport,
} from "@/lib/services/amfiCatalog";

export const revalidate = 86_400;

const AMFI_NAV_REPORT = "https://portal.amfiindia.com/spages/NAVAll.txt";

export async function GET(request: Request) {
  try {
    const response = await fetch(AMFI_NAV_REPORT, {
      next: { revalidate: 86_400 },
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: `AMFI fund catalog returned ${response.status}.` },
        { status: 502 },
      );
    }

    const report = await response.text();
    const schemes = parseAmfiNavReport(report);
    if (schemes.length === 0) {
      return NextResponse.json(
        { error: "AMFI fund catalog did not contain any readable schemes." },
        { status: 502 },
      );
    }

    const fundHouse = new URL(request.url).searchParams.get("amc")?.trim();
    const fundHouses = [...new Set(schemes.map((scheme) => scheme.amc))].sort(
      (a, b) => a.localeCompare(b),
    );
    const asOfDate = latestAmfiNavDate(schemes);

    return NextResponse.json({
      fundHouses,
      schemes: fundHouse
        ? filterAmfiSchemesByFundHouse(schemes, fundHouse)
        : undefined,
      asOfDate,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Could not load the AMFI fund catalog: ${error.message}`
            : "Could not load the AMFI fund catalog.",
      },
      { status: 502 },
    );
  }
}
