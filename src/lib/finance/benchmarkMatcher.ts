import type { CashFlow, SipHolding } from "@/types/portfolio";
import { calculateXirr } from "./xirr";

export interface NavPoint {
  date: string;
  nav: number;
}

export function matchBenchmarkXirr(
  holding: SipHolding,
  navSeries: NavPoint[],
  holdingXirr: number | null,
  asOfDate?: string,
): { benchmarkXirr: number | null; alpha: number | null } {
  const sorted = [...navSeries]
    .filter((point) => Number.isFinite(point.nav) && point.nav > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return { benchmarkXirr: null, alpha: null };

  const navOnOrAfter = (date: string): NavPoint | undefined =>
    sorted.find((point) => point.date >= date);
  let units = 0;
  const syntheticFlows: CashFlow[] = [];
  for (const flow of holding.cashFlows) {
    if (flow.amount >= 0) continue;
    const nav = navOnOrAfter(flow.date);
    if (!nav) continue;
    units += Math.abs(flow.amount) / nav.nav;
    syntheticFlows.push({ date: nav.date, amount: flow.amount });
  }

  const terminalNav = asOfDate
    ? navOnOrAfter(asOfDate) ?? sorted.at(-1)
    : sorted.at(-1);
  if (!terminalNav || units === 0) return { benchmarkXirr: null, alpha: null };
  const benchmarkXirr = calculateXirr(
    syntheticFlows,
    units * terminalNav.nav,
    asOfDate ?? terminalNav.date,
  );
  return {
    benchmarkXirr,
    alpha:
      holdingXirr !== null && benchmarkXirr !== null
        ? holdingXirr - benchmarkXirr
        : null,
  };
}
