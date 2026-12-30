import type { SipHolding } from "@/types/portfolio";
import { addMonths, monthsBetween, parseDate } from "./dates";

export interface TaxExitResult {
  exitLoadFreeUnitsPct: number | null;
  ltcgEligibleUnitsPct: number;
  earliestPenaltyFreeDate: string | null;
  approximated: boolean;
}

export function calculateTaxAndExit(
  holding: SipHolding,
  asOfDate: string,
): TaxExitResult {
  const outflows = holding.cashFlows
    .filter((flow) => flow.amount < 0)
    .sort((a, b) => parseDate(a.date).getTime() - parseDate(b.date).getTime());
  if (outflows.length === 0) {
    return {
      exitLoadFreeUnitsPct: holding.exitLoadMonths === undefined ? null : 0,
      ltcgEligibleUnitsPct: 0,
      earliestPenaltyFreeDate: null,
      approximated: false,
    };
  }

  const approximated = outflows.length === 1 && monthsBetween(holding.startDate, asOfDate) >= 12;
  const tranches = approximated
    ? Array.from({ length: Math.max(1, monthsBetween(holding.startDate, asOfDate)) }, (_, index) => ({
        date: addMonths(
          holding.startDate,
          Math.min(index, monthsBetween(holding.startDate, asOfDate) - 1),
        ),
        amount: Math.abs(outflows[0].amount) / monthsBetween(holding.startDate, asOfDate),
      }))
    : outflows.map((flow) => ({ date: flow.date, amount: Math.abs(flow.amount) }));
  const total = tranches.reduce((sum, tranche) => sum + tranche.amount, 0);
  const exitMonths = holding.exitLoadMonths;
  const exitFree = exitMonths === undefined
    ? null
    : tranches.filter(
        (tranche) => monthsBetween(tranche.date, asOfDate) >= exitMonths,
      );
  const ltcgEligible = tranches.filter(
    (tranche) => monthsBetween(tranche.date, asOfDate) >= 12,
  );
  const nextPenaltyFreeTranche = exitMonths === undefined
    ? undefined
    : tranches.find(
        (tranche) => monthsBetween(tranche.date, asOfDate) < exitMonths,
      );

  return {
    exitLoadFreeUnitsPct:
      exitFree === null
        ? null
        : total === 0
          ? 0
          : (exitFree.reduce((sum, tranche) => sum + tranche.amount, 0) / total) * 100,
    ltcgEligibleUnitsPct:
      total === 0
        ? 0
        : (ltcgEligible.reduce((sum, tranche) => sum + tranche.amount, 0) / total) * 100,
    earliestPenaltyFreeDate: exitMonths === undefined
      ? null
      : nextPenaltyFreeTranche
      ? addMonths(nextPenaltyFreeTranche.date, exitMonths)
      : asOfDate,
    approximated,
  };
}
