import type { FundNavResponse } from "@/lib/services/mfapi";
import type { CashFlow } from "@/types/portfolio";
import { IsoDateSchema } from "@/types/portfolio";

const DAY_MS = 86_400_000;
const NAV_LOOKUP_TOLERANCE_DAYS = 7;

export interface MonthlySipPerformancePoint {
  month: string;
  valuationDate: string;
  netContribution: number;
  cumulativeInvested: number;
  value: number;
  gain: number;
  returnPct: number | null;
}

export interface SipTransactionPerformancePoint {
  date: string;
  kind?: "SIP" | "LUMP_SUM";
  daysHeld: number;
  amount: number;
  nav: number;
  units: number | null;
  currentValue: number | null;
  gain: number | null;
  returnPct: number | null;
}

export interface SipNavSnapshot {
  date: string;
  nav: number;
  previousNav: number | null;
}

function toIsoDate(amfiDate: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(amfiDate);
  if (!match) return null;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  return IsoDateSchema.safeParse(date).success ? date : null;
}

function dayDifference(start: string, end: string): number {
  return (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS;
}

function monthEnd(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
}

function nextMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 7);
}

function normalizedNavPoints(navHistory: FundNavResponse) {
  const navPoints = navHistory.data
    .flatMap((point) => {
      const date = toIsoDate(point.date);
      return date && point.nav > 0 ? [{ date, nav: point.nav }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (navPoints.length === 0) {
    throw new Error("No usable NAV history is available for this fund.");
  }
  return navPoints;
}

function navForContribution(
  date: string,
  navPoints: ReturnType<typeof normalizedNavPoints>,
) {
  const navPoint =
    navPoints.find((point) => point.date >= date) ?? navPoints.at(-1);
  if (!navPoint || Math.abs(dayDifference(date, navPoint.date)) > NAV_LOOKUP_TOLERANCE_DAYS) {
    throw new Error(
      "NAV history is not available near every transaction date, so performance cannot be estimated reliably.",
    );
  }
  return navPoint;
}

export function buildSipTransactionPerformance(
  cashFlows: CashFlow[],
  navHistory: FundNavResponse,
): {
  snapshot: SipNavSnapshot;
  transactions: SipTransactionPerformancePoint[];
} {
  const navPoints = normalizedNavPoints(navHistory);
  const latestNav = navPoints.at(-1)!;
  const transactions = cashFlows
    .filter((flow) => flow.amount !== 0)
    .map((flow) => {
      if (!IsoDateSchema.safeParse(flow.date).success) {
        throw new Error("A transaction date is invalid, so performance cannot be calculated.");
      }
      const navDate = flow.navDate ?? flow.date;
      const transactionNav = navForContribution(navDate, navPoints);
      const amount = -flow.amount;
      const isInvestment = amount > 0;
      const nav = flow.nav ?? transactionNav.nav;
      const units = isInvestment ? flow.units ?? amount / nav : null;
      const currentValue = units === null ? null : units * latestNav.nav;
      const gain = currentValue === null ? null : currentValue - amount;
      return {
        date: flow.date,
        kind: flow.kind,
        daysHeld: Math.max(0, dayDifference(flow.date, latestNav.date)),
        amount,
        nav,
        units,
        currentValue,
        gain,
        returnPct: gain !== null && amount > 0 ? (gain / amount) * 100 : null,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    snapshot: {
      date: latestNav.date,
      nav: latestNav.nav,
      previousNav: navPoints.at(-2)?.nav ?? null,
    },
    transactions,
  };
}

export function buildMonthlySipPerformance(
  cashFlows: CashFlow[],
  navHistory: FundNavResponse,
): MonthlySipPerformancePoint[] {
  const navPoints = normalizedNavPoints(navHistory);
  const contributionFlows = cashFlows
    .filter((flow) => flow.amount !== 0)
    .map((flow) => {
      if (!IsoDateSchema.safeParse(flow.date).success) {
        throw new Error("A transaction date is invalid, so performance cannot be calculated.");
      }
      const navPoint = navForContribution(flow.navDate ?? flow.date, navPoints);
      return {
        date: navPoint.date,
        amount: -flow.amount,
        nav: flow.nav,
        units: flow.units,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (contributionFlows.length === 0) {
    throw new Error("There are no dated SIP transactions to show monthly performance.");
  }

  const firstMonth = contributionFlows[0].date.slice(0, 7);
  const latestDate = navPoints.at(-1)!.date;
  let month = firstMonth;
  let flowIndex = 0;
  let units = 0;
  let cumulativeInvested = 0;
  let previousValue = 0;
  const points: MonthlySipPerformancePoint[] = [];

  while (month <= latestDate.slice(0, 7)) {
    const calendarMonthEnd = monthEnd(month);
    const valuationNav = navPoints.filter((point) => point.date <= calendarMonthEnd).at(-1);
    const periodEnd = valuationNav?.date ?? calendarMonthEnd;
    let netContribution = 0;
    let weightedContribution = 0;
    const daysInMonth = dayDifference(`${month}-01`, calendarMonthEnd) + 1;

    while (
      flowIndex < contributionFlows.length &&
      contributionFlows[flowIndex].date <= periodEnd
    ) {
      const flow = contributionFlows[flowIndex];
      const flowNav = navPoints.find((point) => point.date === flow.date);
      if (!flowNav) {
        flowIndex += 1;
        continue;
      }
      units += flow.units === undefined
        ? flow.amount / (flow.nav ?? flowNav.nav)
        : flow.amount < 0
          ? flow.units
          : -flow.units;
      netContribution += flow.amount;
      const remainingDays = Math.max(0, dayDifference(flow.date, calendarMonthEnd) + 1);
      weightedContribution += flow.amount * (remainingDays / daysInMonth);
      flowIndex += 1;
    }

    if (valuationNav) {
      const value = units * valuationNav.nav;
      const gain = value - previousValue - netContribution;
      const denominator = previousValue + weightedContribution;
      points.push({
        month,
        valuationDate: valuationNav.date,
        netContribution,
        cumulativeInvested: (cumulativeInvested += netContribution),
        value,
        gain,
        returnPct: denominator > 0 ? (gain / denominator) * 100 : null,
      });
      previousValue = value;
    }

    month = nextMonth(month);
  }

  return points;
}
