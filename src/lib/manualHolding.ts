import { addMonths, monthsBetween, todayIso } from "@/lib/finance/dates";
import {
  ManualHoldingSchema,
  type SipHolding,
} from "@/types/portfolio";
import type { z } from "zod";

type ManualHoldingInput = z.infer<typeof ManualHoldingSchema>;

export function buildManualHolding(
  input: ManualHoldingInput,
  existing?: SipHolding,
  asOfDate = todayIso(),
): SipHolding {
  const investedAmount = input.investedAmount ?? existing?.investedAmount ?? 0;
  const currentValue = input.currentValue ?? existing?.currentValue ?? 0;
  const sameScheme =
    existing !== undefined &&
    existing.amc === input.amc &&
    existing.schemeName === input.schemeName &&
    existing.schemeCode === input.schemeCode;
  const preservesActualFlows =
    sameScheme && existing?.cashFlowBasis === "ACTUAL_TRANSACTIONS";
  const flowEndDate = input.sipCloseDate ?? asOfDate;
  const retainedLumpSums =
    sameScheme && existing
      ? existing.cashFlows.filter((flow) => flow.kind === "LUMP_SUM")
      : [];
  const lumpSumInvested = retainedLumpSums.reduce(
    (total, flow) => total + Math.max(0, -flow.amount),
    0,
  );
  const estimatedSipInvestment = Math.max(0, investedAmount - lumpSumInvested);
  const estimatedFlows =
    preservesActualFlows && existing
      ? existing.cashFlows
      : estimatedSipInvestment > 0
        ? (() => {
            const monthCount = Math.max(
              1,
              Math.min(600, monthsBetween(input.startDate, flowEndDate) + 1),
            );
            const monthlyOutflow = estimatedSipInvestment / monthCount;
            return Array.from({ length: monthCount }, (_, index) => ({
              date: addMonths(input.startDate, index),
              amount: -monthlyOutflow,
            }));
          })()
        : [];
  const cashFlows = preservesActualFlows
    ? estimatedFlows
    : [...estimatedFlows, ...retainedLumpSums].sort((a, b) =>
        a.date.localeCompare(b.date),
      );

  return {
    ...existing,
    ...input,
    id: existing?.id ?? `manual-${crypto.randomUUID()}`,
    sipCloseDate: input.sipCloseDate,
    investedAmount,
    currentValue,
    units: input.units ?? (sameScheme ? existing?.units : undefined),
    expenseRatio:
      input.expenseRatio ?? (sameScheme ? existing?.expenseRatio : undefined),
    benchmarkName:
      input.benchmarkName ?? (sameScheme ? existing?.benchmarkName : undefined),
    benchmarkXirr:
      sameScheme &&
      (input.benchmarkName === undefined ||
        input.benchmarkName === existing?.benchmarkName)
        ? existing?.benchmarkXirr
        : undefined,
    categoryMedianXirr: sameScheme
      ? existing?.categoryMedianXirr
      : undefined,
    exitLoadMonths:
      input.exitLoadMonths ?? (sameScheme ? existing?.exitLoadMonths : undefined),
    exitLoadPercent:
      input.exitLoadPercent ?? (sameScheme ? existing?.exitLoadPercent : undefined),
    cashFlowBasis: preservesActualFlows
      ? "ACTUAL_TRANSACTIONS"
      : "ESTIMATED_MONTHLY",
    dataSource: "MANUAL_ENTRY",
    cashFlows,
    topHoldings: sameScheme ? existing?.topHoldings : undefined,
  };
}
