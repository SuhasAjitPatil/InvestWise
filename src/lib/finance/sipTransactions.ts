import type { FundNavResponse } from "@/lib/services/mfapi";
import { IsoDateSchema, type SipHolding } from "@/types/portfolio";

const DAY_MS = 86_400_000;
const NAV_LOOKUP_TOLERANCE_DAYS = 7;

function toIsoDate(amfiDate: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(amfiDate);
  if (!match) return null;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  return IsoDateSchema.safeParse(date).success ? date : null;
}

function dayDifference(start: string, end: string): number {
  return (
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
    DAY_MS
  );
}

function usableNavPoints(navHistory: FundNavResponse, asOfDate: string) {
  return navHistory.data
    .flatMap((point) => {
      const date = toIsoDate(point.date);
      return date && point.nav > 0 && date <= asOfDate
        ? [{ date, nav: point.nav }]
        : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

function navForDate(
  date: string,
  navPoints: ReturnType<typeof usableNavPoints>,
) {
  const point = navPoints.find((item) => item.date >= date) ?? navPoints.at(-1);
  if (!point || Math.abs(dayDifference(date, point.date)) > NAV_LOOKUP_TOLERANCE_DAYS) {
    throw new Error(
      "NAV history is not available near this investment date. Choose a valid date or try again later.",
    );
  }
  return point;
}

function reconstructUnits(
  holding: SipHolding,
  navPoints: ReturnType<typeof usableNavPoints>,
): number {
  if (holding.units !== undefined && holding.units > 0) return holding.units;
  if (holding.cashFlows.length === 0 && holding.currentValue > 0) {
    throw new Error(
      "Existing units are unavailable for this holding. Add the current units before recording an additional investment.",
    );
  }

  return holding.cashFlows.reduce((totalUnits, flow) => {
    const effectiveDate = flow.navDate ?? flow.date;
    const nav = flow.nav ?? navForDate(effectiveDate, navPoints).nav;
    const unitDelta = flow.units ??
      Math.abs(flow.amount) / nav;
    return totalUnits + (flow.amount < 0 ? unitDelta : -unitDelta);
  }, 0);
}

export function addLumpSumToHolding(
  holding: SipHolding,
  input: { date: string; amount: number },
  navHistory: FundNavResponse,
  asOfDate: string,
): SipHolding {
  if (!IsoDateSchema.safeParse(input.date).success) {
    throw new Error("Enter a valid investment date.");
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("Investment amount must be greater than zero.");
  }
  if (!IsoDateSchema.safeParse(asOfDate).success || input.date > asOfDate) {
    throw new Error("Investment date cannot be in the future.");
  }

  const navPoints = usableNavPoints(navHistory, asOfDate);
  const purchaseNav = navForDate(input.date, navPoints);
  const latestNav = navPoints.at(-1);
  if (!latestNav) {
    throw new Error("No usable NAV history is available for this fund.");
  }

  const addedUnits = input.amount / purchaseNav.nav;
  const updatedUnits = reconstructUnits(holding, navPoints) + addedUnits;
  if (!Number.isFinite(updatedUnits) || updatedUnits <= 0) {
    throw new Error("Could not calculate a valid unit balance for this investment.");
  }

  const lumpSum = {
    date: input.date,
    amount: -input.amount,
    kind: "LUMP_SUM" as const,
    navDate: purchaseNav.date,
    nav: purchaseNav.nav,
    units: addedUnits,
  };

  return {
    ...holding,
    investedAmount: holding.investedAmount + input.amount,
    currentValue: updatedUnits * latestNav.nav,
    units: updatedUnits,
    valuationAsOfDate: latestNav.date,
    cashFlows: [...holding.cashFlows, lumpSum].sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
  };
}
